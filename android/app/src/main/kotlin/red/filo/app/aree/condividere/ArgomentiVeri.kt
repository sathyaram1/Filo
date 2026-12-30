package red.filo.app.aree.condividere

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentMap
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import red.filo.app.comune.Componente
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.TabellaFrasi
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.codiceDellaBusta
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Preparata
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.Token
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.intervallo
import red.filo.app.comune.contratti.nomeBreve

/**
 * Quanto si tiene una copia che sembra non servire più. [poco]: fra quando una domanda lascia la barra e quando è scritta nel
 * filo. [ripensarci]: per quanto «Rimetti» ritrova anche il file. [avanzi]: quanto è vecchia una lasciata da un'altra volta.
 */
internal data class Attese(val poco: Long = 60_000, val ripensarci: Long = 600_000, val avanzi: Long = 3_600_000)

/** Una domanda del filo a cui si è tolto qualcosa: [intera] com'era, e i [tolti]. */
private class Sfrondata(var intera: CosaNelFilo.Domanda) {
    val tolti = mutableSetOf<String>()
    fun com() = intera.copy(allegati = intera.allegati.filterNot { it.chi in tolti })
}

/** Lo stesso, di una frase che aspetta di partire. [uscita]: non le restava niente, e se n'è andata. */
private class FraseSfrondata(private val riga: RigaFrase, private val intera: List<Allegato>, private val frasi: TabellaFrasi) {
    val tolti = mutableSetOf<String>()
    private var uscita = false

    suspend fun scrivi() {
        val restano = intera.filterNot { it.chi in tolti }
        when {
            restano.isEmpty() && riga.testo.isBlank() -> if (frasi.togli(riga.id) > 0) uscita = true
            uscita -> { frasi.aggiungi(riga.copy(allegati = allegatiInTesto(restano))); uscita = false }
            else -> frasi.cambiaAllegati(riga.id, allegatiInTesto(restano))
        }
    }
}

/**
 * Le cose allegate, tenute in copia dentro Filo. L'indirizzo di una copia nasce subito, prima dei suoi byte: la barra non
 * aspetta, e barra, filo e frasi in attesa tengono sempre lo stesso.
 */
internal class ArgomentiVeri(private val servizi: Servizi, private val officina: Officina = OfficinaVera, private val attese: Attese = Attese()) : Argomenti {
    private val contesto get() = servizi.contesto
    private val bozza get() = servizi.bozza
    private val cartella by lazy { File(contesto.filesDir, CARTELLA).apply { mkdirs() } }
    private val tagliati by lazy { File(contesto.cacheDir, CARTELLA).apply { mkdirs() } }

    /** Chi legge il file di un'altra app può restare fermo quanto vuole lei: non deve tenersi tutto il posto. */
    private val lettori = Dispatchers.IO.limitedParallelism(4)

    private val lavori: ConcurrentMap<String, Job> = ConcurrentHashMap()
    private val arrivi: ConcurrentMap<String, StatoArgomento> = ConcurrentHashMap()
    private val errori: ConcurrentMap<String, StatoArgomento> = ConcurrentHashMap()
    private val provenienze: ConcurrentMap<String, Uri> = ConcurrentHashMap()

    /** Ciò che si è scoperto di ogni copia: una frase in attesa ha ancora quello che si sapeva quando è stata scritta. */
    private val noti: ConcurrentMap<String, Allegato> = ConcurrentHashMap()
    private val impronte = HashMap<String, String>()
    private val segnati = mutableSetOf<String>()

    /** Per numero di evento. Si tocca solo dentro [nelFilo]. */
    private val sfrondate = HashMap<Long, Sfrondata>()
    private val frasiSfrondate = HashMap<Long, FraseSfrondata>()
    private val nelFilo = Mutex()

    private val _copieFinite = MutableStateFlow(0)
    override val copieFinite = _copieFinite.asStateFlow()

    fun avvia() {
        servizi.ambito.launch {
            var prima = emptySet<String>()
            combine(bozza.contenuto, bozza.tolti) { com, tolti -> com.allegati + tolti }.collect { tutti ->
                tutti.forEach(::prendiInCarico)
                segna()
                val adesso = tutti.map { it.chi }.toSet()
                (prima - adesso).filter(::nostra).forEach { servizi.ambito.launch { delay(attese.poco); cancellaSeNonServe(it) } }
                prima = adesso
            }
        }
        servizi.ambito.launch {
            // La frase se ne va quando la risposta è finita: di ciò che valeva una volta sola si cancella la copia.
            var prima = emptySet<String>()
            servizi.archivio.frasi().tutte().collect { frasi ->
                val adesso = frasi.flatMap { runCatching { allegatiDaTesto(it.allegati) }.getOrDefault(emptyList()) }.filter { it is Allegato.File && it.unaVolta }.map { it.chi }.toSet()
                (prima - adesso).filter(::nostra).forEach { servizi.ambito.launch { delay(attese.poco); cancellaSeNonServe(it) } }
                prima = adesso
            }
        }
        servizi.ambito.launch(Dispatchers.IO) { pulisci() }
    }

    /** Un file di un'altra app: è nella barra quando torna, e la copia comincia. */
    fun accogli(da: Uri, tipoDetto: String?) {
        val chi = nuovo()
        val foto = tipoDetto?.startsWith("image/") == true
        val allegato = if (foto) Allegato.Immagine(chi, "image/jpeg") else Allegato.File(chi, "File", tipoDetto ?: "application/octet-stream")
        // Prima nella barra e poi al lavoro: ciò che il lavoro scopre deve trovarla lì.
        noti[chi] = allegato
        bozza.allega(allegato)
        lavora(allegato, da)
    }

    /** Una cosa che non si può nemmeno cominciare a copiare: il suo posto nella barra dice perché. */
    fun rifiuta(nome: String, perche: StatoArgomento) {
        val allegato = Allegato.File(nuovo(), nome, "application/octet-stream")
        errori[allegato.chi] = perche
        bozza.segna(allegato.chi, perche)
        bozza.allega(allegato)
    }

    // Non con `toList`: chiede quante sono e poi le prende, e se in mezzo l'ultima copia finisce l'app cade.
    suspend fun finiteLeCopie() = lavori.values.forEach { it.join() }

    /** Un file messo nella barra da un'altra area ha l'indirizzo di altri: se ne fa una copia come di uno condiviso. */
    private fun prendiInCarico(allegato: Allegato) {
        val chi = allegato.chi
        // Messo da parte mentre si copiava, torna nella barra con ciò che si sapeva allora.
        saputo(allegato).let { if (it != allegato) bozza.aggiorna(it) }
        if (allegato !is Allegato.File && allegato !is Allegato.Immagine || chi in lavori || chi in errori || chi in noti) return
        if (nostra(chi)) {
            if (copia(chi).exists()) noti[chi] = allegato else errori[chi] = NON_ME_LO_LASCIA
            return
        }
        val nuovo = nuovo()
        val copiato = when (allegato) {
            is Allegato.Immagine -> allegato.copy(indirizzo = nuovo)
            is Allegato.File -> allegato.copy(indirizzo = nuovo)
        }
        noti[nuovo] = copiato
        bozza.aggiorna(copiato, chi)
        lavora(copiato, chi.toUri())
    }

    private fun lavora(allegato: Allegato, da: Uri) {
        val chi = allegato.chi
        provenienze[chi] = da
        errori.remove(chi)
        noti[chi] = allegato
        val lavoro = servizi.ambito.launch(lettori, CoroutineStart.LAZY) {
            try {
                val copiato = servizi.aree.testoDi("$da")?.let { daTesto(it, copia(chi), noti.getValue(chi) as Allegato.File) } ?: copia(
                    da, copia(chi), chi, contesto.contentResolver, officina, servizi.modello.limiti,
                    nome = { nome -> impara(noti.getValue(chi).colNome(nome)) },
                    aChePunto = { frase -> arrivi[chi] = StatoArgomento(frase, StatoArgomento.Tipo.ARRIVA); segna() },
                )
                if (!eUnDoppione(chi, copiato.impronta)) {
                    val pronto = copiato.allegato.let { if (it is Allegato.File) conLePagine(it, servizi.modello.limiti) else it }
                    impara(pronto)
                    scriviNelFilo(pronto)
                }
            } catch (e: NonPreso) {
                errori[chi] = e.stato
                scriviNelFilo(noti.getValue(chi))
            } finally {
                arrivi.remove(chi)
                lavori.remove(chi)
                segna()
                _copieFinite.update { it + 1 }
            }
        }
        lavori[chi] = lavoro
        lavoro.start()
    }

    private fun impara(allegato: Allegato) {
        noti[allegato.chi] = allegato
        bozza.aggiorna(allegato)
    }

    /** Lo stesso argomento con ciò che la copia ha insegnato. Di un file già guardato valgono le pagine scelte dall'utente. */
    fun saputo(allegato: Allegato): Allegato = noti[allegato.chi]?.takeIf { (allegato as? Allegato.File)?.pagine == null } ?: allegato

    private fun Allegato.colNome(nuovo: String): Allegato = when (this) {
        is Allegato.Immagine -> copy(nome = nuovo)
        is Allegato.File -> copy(nome = nuovo)
        else -> this
    }

    /** La stessa cosa due volte nella stessa domanda si vede una volta. */
    private fun eUnDoppione(chi: String, impronta: String): Boolean = synchronized(impronte) {
        val nellaBarra = bozza.contenuto.value.allegati.map { it.chi }
        val altro = impronte[impronta]
        if (altro != null && altro != chi && altro in nellaBarra && chi in nellaBarra) {
            bozza.scarta(chi)
            copia(chi).delete()
            true
        } else {
            impronte[impronta] = chi
            false
        }
    }

    /** La domanda è partita prima che il file fosse pronto: nel filo c'è ciò che si sapeva allora. */
    private suspend fun scriviNelFilo(allegato: Allegato) = nelFilo.withLock {
        fun CosaNelFilo.Domanda.aggiornata() = copy(allegati = allegati.map { if (it.chi == allegato.chi) allegato else it })
        sfrondate.values.forEach { it.intera = it.intera.aggiornata() }
        servizi.filo.conArgomento(allegato.chi).forEach { servizi.filo.aggiorna(it.id, (it.cosa as CosaNelFilo.Domanda).aggiornata()) }
    }

    /** Ciò che si legge sotto ogni argomento, rifatto da capo: chi ci sta dipende da chi altro c'è. */
    @Synchronized
    private fun segna() {
        val allegati = bozza.contenuto.value.allegati
        val stati = HashMap<String, StatoArgomento>()
        note(allegati.filter { it.chi !in errori && it.chi !in arrivi }, servizi.modello.limiti).forEach { (allegato, stato) -> if (stato != null) stati[allegato.chi] = stato }
        stati += arrivi
        stati += errori
        (segnati - stati.keys).forEach { bozza.segna(it, null) }
        stati.forEach { (chi, stato) -> if (bozza.stati.value[chi] != stato) bozza.segna(chi, stato) }
        segnati.clear()
        segnati += stati.keys
    }

    override fun apri(allegato: Allegato) = servizi.navigazione.apri(SCHERMATA_ARGOMENTO, inNavigazione(allegato))

    override fun riprova(allegato: Allegato) {
        lavora(noti[allegato.chi] ?: allegato, provenienze[allegato.chi] ?: return)
        segna()
    }

    override fun voci(allegato: Allegato): List<VoceDiMenu> = listOfNotNull(
        VoceDiMenu("Copia") { copiaNegliAppunti(allegato) }.takeIf { allegato is Allegato.Testo || allegato is Allegato.Link },
        VoceDiMenu("Condividi") { condividi(allegato) }.takeIf { !nostra(allegato.chi) || copia(allegato.chi).exists() },
        VoceDiMenu("Togli dal filo") { servizi.ambito.launch { togliDalFilo(allegato) } },
    )

    private suspend fun togliDalFilo(allegato: Allegato) {
        val chi = allegato.chi
        nelFilo.withLock {
            servizi.filo.conArgomento(chi).forEach { evento ->
                val sua = sfrondate.getOrPut(evento.id) { Sfrondata(evento.cosa as CosaNelFilo.Domanda) }
                sua.tolti += chi
                servizi.filo.aggiorna(evento.id, sua.com())
            }
            // La stessa domanda, se aspetta la rete, è scritta anche fra le frasi che partiranno.
            val frasi = servizi.archivio.frasi()
            frasi.tutte().first().forEach { riga ->
                val suoi = runCatching { allegatiDaTesto(riga.allegati) }.getOrDefault(emptyList())
                if (suoi.none { it.chi == chi }) return@forEach
                val sua = frasiSfrondate.getOrPut(riga.id) { FraseSfrondata(riga, suoi, frasi) }
                sua.tolti += chi
                sua.scrivi()
            }
        }
        if (nostra(chi)) {
            delay(attese.ripensarci)
            cancellaSeNonServe(chi)
        }
    }

    override fun rimetti(allegato: Allegato) {
        servizi.ambito.launch {
            if (nostra(allegato.chi) && !copia(allegato.chi).exists()) errori[allegato.chi] = NON_ME_LO_LASCIA
            nelFilo.withLock {
                val sue = sfrondate.filterValues { it.tolti.remove(allegato.chi) }
                sue.forEach { (id, sua) -> servizi.filo.aggiorna(id, sua.com()) }
                sfrondate -= sue.filterValues { it.tolti.isEmpty() }.keys
                val inAttesa = frasiSfrondate.filterValues { it.tolti.remove(allegato.chi) }
                inAttesa.values.forEach { it.scrivi() }
                frasiSfrondate -= inAttesa.filterValues { it.tolti.isEmpty() }.keys
            }
            segna()
        }
    }

    private fun copiaNegliAppunti(allegato: Allegato) =
        contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(allegato.nomeBreve.take(80), allegato.chi))

    private fun condividi(allegato: Allegato) {
        val intento = Intent(Intent.ACTION_SEND)
        if (nostra(allegato.chi)) {
            val (nome, tipo) = when (allegato) {
                is Allegato.Immagine -> "Foto.jpg" to allegato.tipo
                is Allegato.File -> allegato.nome to allegato.tipo
                else -> return
            }
            val uri = FileProvider.getUriForFile(contesto, contesto.packageName + AUTORITA, copia(allegato.chi), nome)
            // Il permesso di leggere segue `clipData`, non l'extra.
            intento.setType(tipo).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).clipData = ClipData.newRawUri(null, uri)
        } else {
            intento.setType("text/plain").putExtra(Intent.EXTRA_TEXT, allegato.chi)
        }
        val filo = ComponentName(contesto.packageName, "red.filo.app.${Componente.CONDIVIDI.classe}")
        contesto.startActivity(
            Intent.createChooser(intento, null).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(filo)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    override suspend fun perIlModello(domande: List<Messaggio.DellUtente>): List<Preparata> = withContext(Dispatchers.IO) {
        val tutti = domande.flatMap { it.allegati }.map { it.chi }.toSet()
        tutti.mapNotNull { lavori[it] }.joinAll()
        prepara(
            domande.map { it.copy(allegati = it.allegati.map(::comeSiSa)) }, servizi.modello.limiti,
            codice = { codiceDellaBusta(servizi.impostazioni, "${it.chi} ${it.intervallo}") },
            siLegge = ::siLegge,
            parte = ::parte,
            foto = { chi -> officina.aPezzi(copia(chi), servizi.modello.limiti) { File(tagliati, "${copia(chi).name}-${it.first}-${it.last}.jpg") } },
        )
    }

    override suspend fun peso(allegato: Allegato): Token = withContext(Dispatchers.IO) {
        comeSiSa(allegato).takeIf(::siLegge)?.let { peso(it, servizi.modello.limiti).token } ?: Token()
    }

    /** Un testo o un link si leggono da sé; di un file solo la copia, che è passata dai controlli. */
    private fun siLegge(allegato: Allegato) = allegato.chi !in errori &&
        if (allegato is Allegato.File || allegato is Allegato.Immagine) nostra(allegato.chi) && copia(allegato.chi).exists() else true

    /** Di un file tenuto da un'altra volta si riguarda la copia: chi l'ha scritto poteva saperne meno. */
    private fun comeSiSa(allegato: Allegato): Allegato {
        if (!nostra(allegato.chi) || !copia(allegato.chi).exists()) return allegato
        val saputo = noti[allegato.chi] ?: allegato
        if (saputo !is Allegato.File) return saputo
        val chiesto = allegato as? Allegato.File
        val guardato = if (saputo.pagine != null) saputo else runCatching { guarda(saputo) }.getOrDefault(saputo).also { noti[it.chi] = it }
        return if (guardato is Allegato.File) conLePagine(guardato.copy(da = chiesto?.da ?: guardato.da, a = chiesto?.a ?: guardato.a), servizi.modello.limiti) else guardato
    }

    private fun guarda(file: Allegato.File): Allegato {
        val copia = copia(file.chi)
        return when (riconosci(copia.inputStream().use { it.primi(INIZIO) })) {
            Tipo.FOTO -> Allegato.Immagine(file.chi, "image/jpeg", file.nome)
            Tipo.PDF -> file.copy(tipo = PDF, dimensione = copia.length(), pagine = officina.pagine(copia))
            else -> file.copy(tipo = "text/plain", dimensione = copia.length(), pagine = PagineDiTesto(copia).quante)
        }
    }

    /** Il file da mandare: la copia, o le sole pagine chieste. Le stesse pagine danno gli stessi byte, e il fornitore non le fa ripagare. */
    private fun parte(chi: String, pagine: IntRange?): File {
        val intero = copia(chi)
        if (pagine == null) return intero
        val tagliato = File(tagliati, "${intero.name}-${pagine.first}-${pagine.last}.pdf")
        if (tagliato.exists()) return tagliato
        val inCorso = File(tagliati, "${UUID.randomUUID()}.parte")
        runCatching { inCorso.outputStream().buffered().use { a -> conIByte(intero) { tagliaPdf(it, pagine, a) } } }
            .recoverCatching { officina.ridisegna(intero, pagine, inCorso) {} }
            .onFailure { inCorso.delete() }.getOrThrow()
        inCorso.renameTo(tagliato)
        return tagliato
    }

    fun copia(chi: String) = File(cartella, chi.substringAfterLast('/'))
    private fun nuovo() = Uri.fromFile(File(cartella, UUID.randomUUID().toString())).toString()
    fun nostra(chi: String) = chi.startsWith(Uri.fromFile(cartella).toString() + "/")

    private suspend fun cancellaSeNonServe(chi: String) = withContext(Dispatchers.IO) {
        if (serve(chi)) return@withContext
        lavori[chi]?.let { it.cancel(); it.join() }
        copia(chi).delete()
        tagliati.listFiles { file -> file.name.startsWith(copia(chi).name) }?.forEach { it.delete() }
        listOf(errori, noti, provenienze).forEach { it.remove(chi) }
    }

    /** Nella barra, nel filo, in una frase che aspetta, o fra ciò che un'area qualunque ha messo da parte. */
    private suspend fun serve(chi: String): Boolean {
        val nome = copia(chi).name
        fun CosaNelFilo.loRimanda() = (this as CosaNelFilo.Domanda).allegati.any { it.chi == chi && !(it is Allegato.File && it.unaVolta) }
        return (bozza.contenuto.value.allegati + bozza.tolti.value).any { it.chi == chi } || qualcunoRicorda(nome) ||
            servizi.filo.conArgomento(chi).any { it.cosa.loRimanda() } || servizi.archivio.frasi().quanteCon(nome) > 0
    }

    /**
     * Le frasi lasciate a metà le ricorda ogni area nelle sue preferenze: si guardano tutte, senza un elenco delle aree che
     * resterebbe indietro. Il nome di una copia è un codice suo, e altrove non può esserci per caso.
     */
    private fun qualcunoRicorda(nome: String): Boolean =
        File(contesto.filesDir.parentFile, "shared_prefs").list().orEmpty().filter { it.endsWith(".xml") }.any { file ->
            contesto.getSharedPreferences(file.removeSuffix(".xml"), Context.MODE_PRIVATE).all.values.any { nome in it.toString() }
        }

    /** Ciò che è rimasto da un'altra volta: una copia a metà, o una che nessuno nomina più. */
    private suspend fun pulisci() {
        val prima = System.currentTimeMillis() - attese.avanzi
        cartella.listFiles().orEmpty().filter { it.lastModified() < prima }.forEach { if (!serve(Uri.fromFile(it).toString())) it.delete() }
    }

    companion object {
        /** La stessa per ogni area che tiene una copia di un allegato. */
        const val CARTELLA = "allegati"

        /** Come nel manifesto, dopo il nome dell'app. */
        const val AUTORITA = ".argomenti"
    }
}
