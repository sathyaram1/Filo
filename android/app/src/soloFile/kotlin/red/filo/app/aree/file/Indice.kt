package red.filo.app.aree.file

import android.content.Context
import android.database.ContentObserver
import android.database.sqlite.SQLiteFullException
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import androidx.core.content.edit
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import red.filo.app.comune.Freno
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaTestoDiFile
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.normalizza

/** Cosa Filo può vedere adesso: le foto e i documenti sono due permessi, e quello dei documenti apre anche le foto. */
internal data class Vista(val foto: StatoPermesso, val file: StatoPermesso) {
    val documenti get() = file == StatoPermesso.DATO

    /** Chi ha detto no alle foto le tiene fuori, anche se il permesso dei documenti le aprirebbe. */
    val vedeFoto get() = foto == StatoPermesso.DATO || foto == StatoPermesso.IN_PARTE || (foto == StatoPermesso.MAI_CHIESTO && documenti)
    val soloAlcune get() = foto == StatoPermesso.IN_PARTE
    val niente get() = !documenti && !vedeFoto
}

/** Le prime righe di un documento. [cercabile]: con uno spazio davanti a ogni parola, come `FileNoto.paroleNome`. */
internal class Prime(val testo: String, val modificato: Long, val dimensione: Long) {
    val cercabile = " " + normalizza(testo)
}

/** I file com'erano all'ultima occhiata, dal più nuovo. Non cambia più: chi cerca non aspetta chi aggiorna. */
internal class Istantanea(val tutti: List<FileNoto>, val vista: Vista) {
    val perChiave: Map<String, FileNoto> by lazy { tutti.associateBy { it.chiave } }
    val provenienze: Set<String> = tutti.mapNotNullTo(HashSet()) { it.da }
    val daLeggere = tutti.filter { it.siLegge }.take(TESTI)

    companion object {
        /** Duemila lettere l'uno, tenute due volte: ventimila kB. Oltre si leggono i più recenti, e la pagina di Filo lo dice. */
        const val TESTI = 5_000
    }
}

/**
 * L'indice di foto e file: ciò che Android sa di loro, in memoria, e le prime righe dei documenti, anche in archivio. Si
 * tiene da sé: guarda di nuovo quando Android dice che un file è cambiato, e i testi li legge a pezzi, [leggi].
 */
internal class Indice(private val servizi: Servizi, private val adesso: () -> Long = System::currentTimeMillis, private val pazienza: Long = PAZIENZA) {
    private val contesto get() = servizi.contesto
    val telefono = Telefono(contesto, adesso)
    private val ricordi = contesto.getSharedPreferences("file", Context.MODE_PRIVATE)

    // Uno alla volta: due occhiate insieme si passerebbero sopra, e un file alla volta non affatica il telefono.
    private val unaOcchiata = Mutex()
    private val unaLettura = Mutex()
    private val segnali = Channel<Unit>(Channel.CONFLATED)
    private var lavoro: Job? = null

    @Volatile
    var acceso = false
        private set

    @Volatile
    var adessoCe: Istantanea? = null
        private set

    private val testi = ConcurrentHashMap<Long, Prime>()

    /** Quelli già aperti, anche se dentro non c'era niente: non si rileggono all'infinito. */
    private val aperti = ConcurrentHashMap<Long, Pair<Long, Long>>()
    val vocabolario = Vocabolario()

    @Volatile
    var nascosti: Set<String> = emptySet()

    private val _quanti = MutableStateFlow<Int?>(null)

    /** Quanti file conosce. Nullo finché non ha guardato. */
    val quanti = _quanti.asStateFlow()

    private val _cambi = MutableStateFlow(0)

    /** Cresce quando ciò che si è già mostrato può non valere più: la prima occhiata, un file sparito. */
    val cambi = _cambi.asStateFlow()
    fun cambiato() = _cambi.update { it + 1 }

    private val osservatore = object : ContentObserver(null) {
        override fun onChange(daNoi: Boolean, uri: Uri?) {
            segnali.trySend(Unit)
        }
    }

    fun vista() = Vista(servizi.permessi.stato(Permesso.FOTO), servizi.permessi.stato(Permesso.FOTO_E_FILE))

    fun prime(file: FileNoto): Prime? = testi[file.id]
    fun letto(file: FileNoto) = aperti[file.id] == file.modificato to file.dimensione
    fun siVede(file: FileNoto) = file.chiave !in nascosti

    /** Quanti documenti sono stati letti, e su quanti: quelli nascosti non si leggono. */
    fun aChePunto(): Pair<Int, Int> {
        val tutti = adessoCe?.daLeggere.orEmpty().filter(::siVede)
        return tutti.count(::letto) to tutti.size
    }

    @Synchronized
    fun accendi() {
        if (acceso) return
        acceso = true
        lavoro = servizi.ambito.launch(Dispatchers.IO) {
            prova {
                for (riga in servizi.archivio.testiDeiFile().tutti()) {
                    aperti[riga.id] = riga.modificato to riga.dimensione
                    riga.testo?.let { tieni(riga.id, Prime(it, riga.modificato, riga.dimensione)) }
                }
            }
            runCatching { contesto.contentResolver.registerContentObserver(Telefono.TUTTI, true, osservatore) }
            segnali.trySend(Unit)
            for (segnale in segnali) {
                val inizio = SystemClock.elapsedRealtime()
                prova { guarda() }
                // Trenta foto salvate insieme sono trenta segnali: si riposa quanto basta a non tenere occupato il telefono.
                delay(maxOf(RIPOSO, (SystemClock.elapsedRealtime() - inizio) * 4))
            }
        }
    }

    /**
     * Non deve restare niente: né in memoria né in archivio. Si chiama anche a chi parte già spento: Android può aver chiuso
     * l'app fra il tocco e la cancellazione.
     */
    suspend fun spegni() {
        acceso = false
        contesto.contentResolver.unregisterContentObserver(osservatore)
        lavoro?.cancelAndJoin()
        // Se Android non risponde quel lavoro non troverà niente da fare: ciò che si è letto va cancellato lo stesso.
        runCatching { LeggeIDocumenti.spegni(contesto) }
        unaOcchiata.withLock {
            unaLettura.withLock {
                adessoCe = null
                _quanti.value = null
                testi.clear()
                aperti.clear()
                vocabolario.svuota()
                Miniature.svuota()
                ricordi.edit { clear() }
                prova { servizi.archivio.testiDeiFile().svuota() }
            }
        }
        cambiato()
    }

    /** Un permesso dato o tolto non manda segnali: se ne accorge chi cerca. */
    fun guardaPresto() {
        segnali.trySend(Unit)
    }

    suspend fun guarda() = withContext(Dispatchers.IO) {
        unaOcchiata.withLock {
            if (!acceso) return@withLock
            val prima = adessoCe
            val vista = vista()
            val visti = if (vista.niente) emptyList() else telefono.elenco(prima?.tutti.orEmpty().associateBy { it.id }) ?: return@withLock
            val scelte = if (vista.soloAlcune) scelte(vista, visti) else null
            val miei = if (scelte == null && vista.vedeFoto) visti else visti.filter { !it.daVedere || (vista.vedeFoto && scelte != null && it.id in scelte) }
            if (!acceso) return@withLock
            val ora = Istantanea(miei, vista)
            adessoCe = ora
            _quanti.value = miei.size
            miei.forEach { if (prima?.perChiave?.containsKey(it.chiave) != true) vocabolario.impara(it.paroleNome) }
            val restano = ora.daLeggere.filter(::siVede).mapTo(HashSet()) { it.id }
            // Senza permesso l'elenco è vuoto e i testi se ne vanno: ciò che Filo non può più vedere, o mostrare, non lo tiene.
            scorda(aperti.keys.filter { it !in restano })
            val vedeAltro = prima == null || prima.vista != vista
            if (vedeAltro || prima.tutti.any { it.chiave !in ora.perChiave }) cambiato()
            // Chi ha appena dato il permesso ha ancora la frase scritta: può aspettare un file che si trova solo dal testo.
            servizi.ambito.launch(Dispatchers.IO) { prova { leggi(soloNuovi = true); if (vedeAltro) cambiato(); if (acceso && mancano().isNotEmpty()) LeggeIDocumenti.accendi(contesto) } }
        }
    }

    /**
     * Con l'accesso a tutti i file Android non dice più quali foto erano state scelte: si ricorda quelle di prima, e se ne
     * sono state aggiunte lo si chiede a lui. Se risponde con tutte non è una risposta.
     */
    private fun scelte(vista: Vista, visti: List<FileNoto>): Set<Long> {
        val foto = visti.filter { it.daVedere }
        val ricordate = ricordi.getString(FOTO_SCELTE, null).orEmpty().split(' ').mapNotNullTo(HashSet()) { it.toLongOrNull() }
        val scelte = if (!vista.documenti) foto.mapTo(HashSet()) { it.id } else {
            val ultime = telefono.ultimaScelta().orEmpty().intersect(foto.mapTo(HashSet()) { it.id })
            if (ultime.size < foto.size) ricordate + ultime else ricordate
        }
        if (scelte != ricordate) ricordi.edit { putString(FOTO_SCELTE, scelte.joinToString(" ")) }
        return scelte
    }

    private suspend fun scorda(id: List<Long>) {
        id.forEach { aperti.remove(it); testi.remove(it) }
        id.chunked(500).forEach { servizi.archivio.testiDeiFile().togli(it) }
    }

    /** Un file che l'utente non vuole più vedere fra i risultati: se ne va anche ciò che se n'era letto. */
    suspend fun dimentica(file: FileNoto) = unaLettura.withLock { scorda(listOf(file.id)) }

    private fun mancano() = adessoCe?.daLeggere.orEmpty().filter { siVede(it) && !letto(it) }

    /**
     * Legge i documenti che mancano, uno alla volta e dal più nuovo. [soloNuovi]: quelli appena arrivati, che si cercano
     * subito; gli altri aspettano il telefono fermo o in carica. → vero se non ne resta nessuno.
     */
    suspend fun leggi(soloNuovi: Boolean): Boolean = withContext(Dispatchers.IO) {
        val daQui = Instant.ofEpochMilli(adesso()).atZone(ZoneId.systemDefault()).toLocalDate().minusDays(GIORNI_NUOVI)
        var fatti = 0
        while (!soloNuovi || fatti < NUOVI_ALLA_VOLTA) {
            ensureActive()
            // Un documento alla volta anche qui: fra l'uno e l'altro passano chi spegne, chi nasconde e un file appena arrivato.
            unaLettura.withLock {
                if (!acceso) return@withContext false
                val file = mancano().firstOrNull { !soloNuovi || (it.giorno != null && it.giorno >= daQui) } ?: return@withContext mancano().isEmpty()
                if (contesto.filesDir.usableSpace < SPAZIO) return@withContext false
                try {
                    apri(file)
                } catch (_: SQLiteFullException) {
                    // Si tiene ciò che c'è: la ricerca funziona, e dice a che punto è rimasta.
                    return@withContext false
                }
            }
            fatti++
        }
        mancano().isEmpty()
    }

    private suspend fun apri(file: FileNoto) {
        val chiLegge = currentCoroutineContext()
        val inizio = System.nanoTime()
        fun nonServePiu() = !acceso || !siVede(file) || !chiLegge.isActive
        // Un file che fa chiudere l'app si riproverebbe a ogni partenza: alla terza volta si lascia perdere.
        val volte = if (ricordi.getString(IN_CORSO, null) == file.chiave) ricordi.getInt(VOLTE, 0) + 1 else 1
        val testo = if (volte > 2) null else {
            ricordi.edit(commit = true) { putString(IN_CORSO, file.chiave); putInt(VOLTE, volte) }
            val freno = Freno { nonServePiu() || (System.nanoTime() - inizio) / 1_000_000 > pazienza }
            try {
                contesto.contentResolver.openInputStream(file.indirizzo)?.use { primeRighe(file.nome, file.tipo, it, freno) }
            } catch (e: Exception) {
                Log.w("File", "Un documento non si legge: ${e.javaClass.simpleName}")
                null
            } catch (_: StackOverflowError) {
                null
            } catch (_: OutOfMemoryError) {
                null
            }
        }
        // Lasciato a metà da chi ha spento o nascosto, o da Android: non è «letto e senza testo».
        if (!nonServePiu()) {
            servizi.archivio.testiDeiFile().metti(RigaTestoDiFile(file.id, file.modificato, file.dimensione, testo))
            aperti[file.id] = file.modificato to file.dimensione
            if (testo == null) testi.remove(file.id) else tieni(file.id, Prime(testo, file.modificato, file.dimensione))
        }
        ricordi.edit { remove(IN_CORSO); remove(VOLTE) }
    }

    private fun tieni(id: Long, prime: Prime) {
        testi[id] = prime
        vocabolario.impara(prime.cercabile)
    }

    private inline fun prova(cosa: () -> Unit) = try {
        cosa()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        // Un guasto dell'elenco di Android o dell'archivio non deve chiudere la casa: al prossimo segnale si riprova.
        Log.w("File", "Indice", e).let {}
    }

    private companion object {
        const val RIPOSO = 1_000L
        const val GIORNI_NUOVI = 7L
        const val NUOVI_ALLA_VOLTA = 30

        /** Quanto può durare un documento, in millisecondi: uno vero ne chiede qualche centinaio. Oltre, si trova dal nome. */
        const val PAZIENZA = 10_000L

        /** Sotto, Android avvisa già l'utente che non c'è più posto. */
        const val SPAZIO = 200L shl 20
        const val FOTO_SCELTE = "foto_scelte"
        const val IN_CORSO = "in_corso"
        const val VOLTE = "volte"
    }
}

/** Le parole che ci sono nei nomi e nei testi, per iniziale: servono a capire una parola scritta male. */
internal class Vocabolario {
    private val perIniziale = ConcurrentHashMap<Char, MutableSet<String>>()

    fun impara(cercabile: String) {
        for (parola in cercabile.split(' ')) {
            if (parola.length !in 4..24 || parola.any { it.isDigit() }) continue
            perIniziale.getOrPut(parola[0]) { ConcurrentHashMap.newKeySet() }.add(parola)
        }
    }

    fun conIniziale(lettera: Char): Set<String> = perIniziale[lettera].orEmpty()
    fun svuota() = perIniziale.clear()
}
