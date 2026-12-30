package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Log
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import java.io.File
import java.io.FilterOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa

internal sealed interface Salvataggio {
    data object Fermo : Salvataggio
    class InCorso(val a: Avanzamento, val nota: String? = null) : Salvataggio
    class Fatto(val nome: String, val dove: Uri, val frase: String) : Salvataggio
    class NonRiuscito(val frase: String) : Salvataggio
}

internal sealed interface Rimessa {
    data object Ferma : Rimessa
    class InCorso(val a: Avanzamento) : Rimessa
    class Rifiutata(val frase: String) : Rimessa
    class DaConfermare(val anteprima: Anteprima) : Rimessa
    /** [evento]: nullo se i dati sono entrati ma non si è potuto tenere ciò che serve ad annullare. */
    class Fatta(val frase: String, val evento: Long?) : Rimessa
    class NonRiuscita(val frase: String) : Rimessa
}

internal class Anteprima(
    val scritta: Long,
    val novita: Novita,
    val impostazioni: ImpostazioniRimesse,
    /** Se sul telefono c'è già qualcosa: solo allora una cosa del file può essere stata tolta apposta. */
    val cEraGia: Boolean,
    /** Quelle a metà che qui non ci sono. */
    val frasi: List<Bozza.Contenuto>,
    val piuNuova: Boolean,
) {
    val niente get() = novita.nuove == 0L && novita.completate == 0L && impostazioni.cambi.isEmpty() && frasi.isEmpty()
}

/**
 * L'ultima copia riuscita. [impronta]: di ciò che c'era, per sapere se è ancora completa. [trovata]: se il file è ancora
 * dov'era, nullo finché non si è guardato.
 */
internal class UltimaCopia(val quando: Long, val nome: String, val dove: Uri, val notifiche: Long, val impronta: String, val trovata: Boolean? = null)

/**
 * I lavori lunghi sui dati, uno alla volta: chi arriva mentre ce n'è un altro aspetta il suo turno. Stanno in
 * [Servizi.ambito]: uscire dalla schermata o cambiare app non li ferma, e chi torna li ritrova al punto in cui sono.
 */
internal class Lavori(private val servizi: Servizi, private val posti: Posti = Posti(servizi.contesto), private val adesso: () -> Long = System::currentTimeMillis) {
    private val ricordi = servizi.contesto.getSharedPreferences("copia_dei_dati", Context.MODE_PRIVATE)

    private val _contenuto = MutableStateFlow<Contenuto?>(null)
    private val _salvataggio = MutableStateFlow<Salvataggio>(Salvataggio.Fermo)
    private val _rimessa = MutableStateFlow<Rimessa>(Rimessa.Ferma)
    private val _ultima = MutableStateFlow(leggiUltima())

    /** Nullo finché non è contato: si vede un trattino, mai uno zero. */
    val contenuto: StateFlow<Contenuto?> = _contenuto.asStateFlow()
    val salvataggio: StateFlow<Salvataggio> = _salvataggio.asStateFlow()
    val rimessa: StateFlow<Rimessa> = _rimessa.asStateFlow()
    val ultima: StateFlow<UltimaCopia?> = _ultima.asStateFlow()

    private val turno = Mutex()
    private val conti = Mutex()
    private val salvataggi = SupervisorJob(servizi.ambito.coroutineContext[Job])
    private val rimesse = SupervisorJob(servizi.ambito.coroutineContext[Job])
    private val inCorso get() = (salvataggi.children + rimesse.children).filter { !it.isCompleted }

    @Volatile
    private var letta: CopiaLetta? = null
    private val appoggio get() = File(posti.appoggio, "copia.db")

    private val aperte = mutableSetOf<String>()

    // Com'è finito l'ultimo, dopo che la sua schermata si è chiusa: ci torna solo il tocco sull'avviso.
    @Volatile
    private var salvataggioDaParte: Salvataggio? = null

    @Volatile
    private var rimessaDaParte: Rimessa? = null

    val alLavoro get() = inCorso.any()

    fun nomeProposto(): String = "Filo " + Instant.ofEpochMilli(adesso()).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH.mm")) + ".zip"

    /** All'avvio: toglie ciò che è rimasto a metà quando il telefono si è spento. Nel suo turno, o toglierebbe il file a chi comincia adesso. */
    fun ripulisci() {
        servizi.ambito.launch(Dispatchers.IO) {
            turno.withLock {
                if (alLavoro) return@launch
                posti.appoggio.deleteRecursively()
                ricordi.getString(IN_CORSO, null)?.let { posti.togli(it.toUri()) }
                ricordi.edit { remove(IN_CORSO) }
            }
        }
    }

    fun conta() = servizi.ambito.launch(Dispatchers.IO) { riconta() }

    /** Uno per volta: due conti sovrapposti potrebbero lasciare scritto il più vecchio. */
    private suspend fun riconta() = conti.withLock {
        guarda()
        _contenuto.value = servizi.contenuto(eventoDellaCopia())
    }

    /** Il file è dell'utente: può averlo tolto o spostato senza che Filo lo sappia. */
    fun guardaLaCopia() = servizi.ambito.launch(Dispatchers.IO) { conti.withLock { guarda() } }

    private fun guarda() { _ultima.value = leggiUltima()?.run { UltimaCopia(quando, nome, dove, notifiche, impronta, trovata = cE(this)) } }

    private fun cE(copia: UltimaCopia) = !ricordi.getBoolean(RISCRITTA, false) && posti.cEAncora(copia.dove)

    fun fermaSalvataggio() = salvataggi.cancelChildren()

    fun fermaRimessa() = rimesse.cancelChildren()

    fun ferma() {
        fermaSalvataggio()
        fermaRimessa()
    }

    suspend fun aspetta() { while (true) (inCorso.firstOrNull() ?: return).join() }

    /** Uscendo da [schermata] un esito già letto non deve ripresentarsi la volta dopo. */
    fun lascia(schermata: String) {
        aperte -= schermata
        mettiVia(schermata)
    }

    private fun mettiVia(schermata: String) {
        if (schermata == SCHERMATA_SALVA) {
            val esito = _salvataggio.getAndUpdate { if (it is Salvataggio.InCorso) it else Salvataggio.Fermo }
            if (esito is Salvataggio.Fatto || esito is Salvataggio.NonRiuscito) salvataggioDaParte = esito
            return
        }
        val esito = _rimessa.getAndUpdate { if (it is Rimessa.InCorso) it else Rimessa.Ferma }
        if (esito is Rimessa.InCorso) return
        // Il file letto si butta qui sotto: resta il motivo, e si riparte scegliendolo.
        if (esito is Rimessa.NonRiuscita) rimessaDaParte = Rimessa.Rifiutata(esito.frase)
        if (esito is Rimessa.Fatta || esito is Rimessa.Rifiutata) rimessaDaParte = esito
        letta = null
        servizi.ambito.launch(Dispatchers.IO) { turno.withLock { if (letta == null) appoggio.delete() } }
    }

    /**
     * Entrando in [schermata], prima che si disegni. Dall'avviso si ritrova com'è finita, anche se nel frattempo si è tornati
     * in casa. Da altrove si viene per un'altra copia, e un lavoro riuscito mentre nessuno guardava starebbe al posto del
     * comando; uno non riuscito resta, perché il comando ce l'ha con sé e altrove non è scritto.
     */
    fun entra(schermata: String, daUnAvviso: Boolean) {
        // Il telefono che gira ridisegna, non fa rientrare.
        if (!aperte.add(schermata)) return
        if (!daUnAvviso) {
            if (if (schermata == SCHERMATA_SALVA) _salvataggio.value is Salvataggio.Fatto else _rimessa.value is Rimessa.Fatta) mettiVia(schermata)
        } else if (schermata == SCHERMATA_SALVA) {
            salvataggioDaParte?.let { _salvataggio.compareAndSet(Salvataggio.Fermo, it) }
        } else {
            rimessaDaParte?.let { _rimessa.compareAndSet(Rimessa.Ferma, it) }
        }
    }

    private fun lavora(quali: Job, cosa: suspend CoroutineScope.() -> Unit) {
        servizi.ambito.launch(quali + Dispatchers.IO, block = cosa)
        TieniVivo.finche(servizi.contesto)
    }

    fun salva(dove: Uri) = lavora(salvataggi) {
        try {
            // Il file, vuoto, Android l'ha già creato: rinunciare in silenzio lo lascerebbe lì col nome di una copia.
            if (turno.isLocked) _salvataggio.update { it as? Salvataggio.InCorso ?: Salvataggio.InCorso(Avanzamento("Aspetto che finisca l'altro lavoro", 0f)) }
            turno.withLock {
                val esito = salvato(dove)
                withContext(NonCancellable) {
                    runCatching { riconta() }
                    // Per ultimo: chi lo vede può già chiedere altro.
                    _salvataggio.value = esito
                    Avviso.seAltrove(servizi, if (esito is Salvataggio.Fatto) "Dati salvati" else "I dati non sono stati salvati", SCHERMATA_SALVA)
                }
            }
        } catch (e: CancellationException) {
            posti.togli(dove)
            _salvataggio.value = Salvataggio.Fermo
            throw e
        } finally {
            if (ricordi.getString(IN_CORSO, null) == dove.toString()) ricordi.edit(commit = true) { remove(IN_CORSO) }
        }
    }

    private suspend fun salvato(dove: Uri): Salvataggio {
        _salvataggio.value = Salvataggio.InCorso(Avanzamento("Preparo la copia", 0f))
        salvataggioDaParte = null
        posti.ricorda(dove)
        ricordi.edit(commit = true) {
            putString(IN_CORSO, dove.toString())
            // Da qui la copia di prima non c'è più, comunque vada questa.
            if (ricordi.getString("dove", null) == dove.toString()) putBoolean(RISCRITTA, true)
        }
        return try {
            scrivi(dove)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            posti.togli(dove)
            Salvataggio.NonRiuscito((e as? NonSiSalva)?.frase ?: if (spazioFinito(e)) "Lo spazio è finito prima della fine. Scegli un altro posto." else "Qui non riesco a scrivere. Scegli un altro posto.")
        }
    }

    private class NonSiSalva(val frase: String) : Exception(frase)

    private suspend fun scrivi(dove: Uri): Salvataggio.Fatto {
        val quando = adesso()
        val (contenuto, scritti) = (posti.apriPerScrivere(dove) ?: throw IOException("niente da aprire")).use { file ->
            val previsti = servizi.contenuto().byte
            val libero = posti.libero(file)
            if (libero != null && libero < previsti) throw NonSiSalva("Servono circa ${misura(previsti)}, qui ne hai ${misura(libero)}. Scegli un altro posto.")
            val nota = if (libero == null) "Questo posto non dice quanto spazio ha. Servono circa ${misura(previsti)}" else null
            val fuori = Contati(ParcelFileDescriptor.AutoCloseOutputStream(file.dup()).buffered(BLOCCO))
            val contenuto = fuori.use { servizi.scriviCopia(it, quando) { a -> _salvataggio.value = Salvataggio.InCorso(Avanzamento(a.frase, a.quanto * PER_SCRIVERE), nota) } }
            // Una chiavetta staccata subito dopo avrebbe solo metà file; un disco in rete non lo sa fare, e va bene così.
            runCatching { file.fileDescriptor.sync() }
            contenuto to fuori
        }
        coroutineContext.ensureActive()
        if (!siRilegge(dove, scritti)) throw NonSiSalva("La copia non si rilegge come l'ho scritta. Riprova, o scegli un altro posto.")

        return withContext(NonCancellable) {
            val nome = posti.nome(dove) ?: nomeProposto()
            val frase = "Salvato e riletto: " + contenuto.notifiche.tabella.quante(contenuto.notifiche.righe) +
                contenuto.notifiche.al?.let { ", l'ultima ${del(giorno(it))} alle ${ora(it)}" }.orEmpty()
            // La copia è buona anche se il filo, per esempio a memoria piena, non se lo può scrivere.
            val evento = runCatching { servizi.filo.aggiungi(CosaNelFilo.Azione("Dati salvati in «$nome»: ${contenuto.notifiche.tabella.quante(contenuto.notifiche.righe)}")) }.getOrNull()
            ricordi.edit(commit = true) {
                remove(RISCRITTA)
                putLong("quando", quando); putString("nome", nome); putString("dove", dove.toString())
                putLong("notifiche", contenuto.notifiche.righe)
                putString("impronta", contenuto.impronta)
                putLong(EVENTO, evento?.id ?: -1)
            }
            Salvataggio.Fatto(nome, dove, frase)
        }
    }

    private suspend fun siRilegge(dove: Uri, scritti: Contati): Boolean {
        val riletto = MessageDigest.getInstance("SHA-256")
        val lavoro = coroutineContext
        var byte = 0L
        (posti.apri(dove) ?: return false).use { dentro ->
            val pezzo = ByteArray(BLOCCO)
            while (true) {
                val letti = dentro.read(pezzo)
                if (letti < 0) break
                lavoro.ensureActive()
                riletto.update(pezzo, 0, letti)
                byte += letti
                val fatto = byte.toFloat() / scritti.byte.coerceAtLeast(1)
                _salvataggio.value = Salvataggio.InCorso(Avanzamento("Rileggo la copia", PER_SCRIVERE + (1 - PER_SCRIVERE) * fatto.coerceAtMost(1f)))
            }
        }
        return byte == scritti.byte && riletto.digest().contentEquals(scritti.impronta())
    }

    fun leggi(dove: Uri) = lavora(rimesse) {
        try {
            aspettaIlTurnoPerRimettere()
            turno.withLock { _rimessa.value = letto(dove) }
        } catch (e: CancellationException) {
            _rimessa.value = Rimessa.Ferma
            throw e
        }
    }

    private fun aspettaIlTurnoPerRimettere() {
        if (turno.isLocked) _rimessa.update { it as? Rimessa.InCorso ?: Rimessa.InCorso(Avanzamento("Aspetto che finisca l'altro lavoro", 0f)) }
    }

    private suspend fun letto(dove: Uri): Rimessa {
        _rimessa.value = Rimessa.InCorso(Avanzamento("Leggo il file", 0f))
        rimessaDaParte = null
        val copia = File(posti.appoggio, "copia.zip")
        return try {
            appoggio.delete()
            copiaQui(dove, copia)
            val lettaOra = servizi.leggiCopia(copia, appoggio) { _rimessa.value = Rimessa.InCorso(it) }
            letta = lettaOra
            val cEraGia = servizi.contenuto(eventoDellaCopia()).righe > 0
            Rimessa.DaConfermare(Anteprima(lettaOra.scritta, servizi.confronta(appoggio), servizi.daRimettere(lettaOra.impostazioni), cEraGia, servizi.nuove(lettaOra.frasi), lettaOra.piuNuova))
        } catch (e: CancellationException) {
            throw e
        } catch (e: FileRifiutato) {
            Rimessa.Rifiutata(e.perche.frase)
        } catch (e: Exception) {
            Rimessa.Rifiutata((if (spazioFinito(e)) Rifiuto.SENZA_POSTO else Rifiuto.NON_SI_APRE).frase)
        } finally {
            copia.delete()
        }
    }

    /** Lo zip si legge dal fondo, e un disco in rete dà il file solo dall'inizio: prima se ne fa una copia qui. */
    private suspend fun copiaQui(dove: Uri, copia: File) {
        // Lo zip, le righe lette e quelle nell'archivio: circa dieci volte il file.
        posti.grandezza(dove)?.let { if (it * 10 > posti.appoggio.usableSpace) throw FileRifiutato(Rifiuto.SENZA_POSTO) }
        val lavoro = coroutineContext
        val dentro: InputStream = posti.apri(dove) ?: throw IOException("niente da aprire")
        dentro.use {
            copia.outputStream().use { fuori ->
                val pezzo = ByteArray(BLOCCO)
                while (true) { val n = it.read(pezzo); if (n < 0) break; lavoro.ensureActive(); fuori.write(pezzo, 0, n) }
            }
        }
    }

    fun aggiungi() {
        val copia = letta ?: return
        val prima = _rimessa.value
        lavora(rimesse) {
            try {
                aspettaIlTurnoPerRimettere()
                val lavoro = coroutineContext
                turno.withLock {
                    withContext(NonCancellable) {
                        val esito = aggiunta(copia, lavoro)
                        runCatching { riconta() }
                        _rimessa.value = esito
                        Avviso.seAltrove(servizi, if (esito is Rimessa.Fatta) "Dati rimessi" else "I dati non sono stati rimessi", SCHERMATA_RIMETTI)
                    }
                }
            } catch (e: CancellationException) {
                // Il file letto è ancora qui e nell'archivio non è entrato niente: si può ripartire da «Aggiungi».
                _rimessa.value = prima
                throw e
            }
        }
    }

    private suspend fun aggiunta(copia: CopiaLetta, lavoro: CoroutineContext): Rimessa {
        _rimessa.value = Rimessa.InCorso(Avanzamento("Aggiungo", 0f))
        rimessaDaParte = null
        val novita = try {
            servizi.unisci(appoggio, lavoro) { _rimessa.value = Rimessa.InCorso(it) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            return Rimessa.NonRiuscita(if (spazioFinito(e)) Rifiuto.SENZA_POSTO.frase else "Non sono riuscito ad aggiungere i dati. Sono come prima.")
        }
        // I dati sono entrati: da qui un guasto può togliere «Annulla», non far dire che sono come prima.
        letta = null
        val cambi = servizi.daRimettere(copia.impostazioni).cambi
        val aMeta = servizi.nuove(copia.frasi)
        val frase = fraseDellaRimessa(novita, aMeta.size, cambi.size)
        val evento = runCatching { annullabile(frase, cambi, aMeta) }.onFailure { Log.w("Filo", "Rimessa senza Annulla", it) }.getOrNull()
        if (evento == null) runCatching { servizi.filo.aggiungi(CosaNelFilo.Azione(frase)) }
        return Rimessa.Fatta(frase, evento)
    }

    /** Mette le impostazioni e le frasi a metà, e tiene ciò che serve a tornare indietro. → l'evento che porta «Annulla». */
    private suspend fun annullabile(frase: String, cambi: List<Cambio>, aMeta: List<Bozza.Contenuto>): Long {
        servizi.rimetti(cambi)
        FrasiAMeta(servizi.contesto).aggiungi(aMeta)
        val ricevuta = adesso().toString()
        tieniPerAnnullare(appoggio, posti.giornale) { scriviCambi(it, ricevuta, cambi); scriviFrasi(it, aMeta) }
        // Il giornale è uno: l'«Annulla» della rimessa di prima non saprebbe più cosa togliere.
        val prima = ricordi.getLong(RIMESSA, -1)
        if (prima >= 0) servizi.filo.aggiorna(prima, CosaNelFilo.Azione(ricordi.getString(FRASE_RIMESSA, null).orEmpty()))
        val evento = servizi.filo.aggiungi(CosaNelFilo.Azione(frase, Disfa(RIMETTI_DATI, ricevuta)))
        ricordi.edit(commit = true) { putLong(RIMESSA, evento.id); putString(FRASE_RIMESSA, frase) }
        return evento.id
    }

    /** Vero solo se quella è l'ultima rimessa, e adesso è tolta. */
    suspend fun annullaRimessa(ricevuta: String): Boolean = withContext(Dispatchers.IO) {
        turno.withLock {
            val giornale = posti.giornale
            if (!giornale.exists()) return@withLock false
            val cambi = leggiCambi(giornale, ricevuta) ?: return@withLock false
            val aMeta = leggiFrasi(giornale)
            servizi.togliRimesse(giornale)
            servizi.disfa(cambi)
            aMeta.forEach(FrasiAMeta(servizi.contesto)::togli)
            giornale.delete()
            ricordi.edit(commit = true) { remove(RIMESSA) }
            conta()
            true
        }
    }

    /** Si ferma ciò che è in corso, e Filo riparte vuoto. */
    suspend fun cancellaTutto() = withContext(NonCancellable + Dispatchers.IO) {
        ferma()
        aspetta()
        Cancellazione.conferma(servizi, leggiUltima()?.takeIf { posti.suQuestoTelefono(it.dove) && cE(it) }?.nome)
    }

    private fun eventoDellaCopia() = ricordi.getLong(EVENTO, -1)

    private fun leggiUltima(): UltimaCopia? = ricordi.getString("dove", null)?.let {
        UltimaCopia(ricordi.getLong("quando", 0), ricordi.getString("nome", null).orEmpty(), it.toUri(), ricordi.getLong("notifiche", 0), ricordi.getString("impronta", null).orEmpty())
    }

    private companion object {
        const val IN_CORSO = "in_corso"

        /** Vero da quando si riscrive il file dell'ultima copia a quando la nuova è riuscita. */
        const val RISCRITTA = "riscritta"
        const val EVENTO = "evento"
        const val RIMESSA = "evento_rimessa"
        const val FRASE_RIMESSA = "frase_rimessa"
        const val BLOCCO = 256 * 1024

        /** Quanta parte della barra è scrivere: rileggere è più svelto. */
        const val PER_SCRIVERE = 0.9f
    }
}

/** Le frasi della copia che qui non ci sono. */
private fun Servizi.nuove(dallaCopia: List<Bozza.Contenuto>) = dallaCopia.distinct() - frasiSenzaChiavi(contesto, senzaChiavi()).toSet()

private fun fraseDellaRimessa(novita: Novita, frasi: Int, impostazioni: Int): String {
    val notifiche = novita.notifiche.nuove
    val resto = novita.ilResto() + ilRestoFuori(frasi, impostazioni)
    return when {
        notifiche > 0 -> (if (notifiche == 1L) "Aggiunta 1 notifica" else "Aggiunte ${notifiche.scritto()} notifiche") +
            // Resta scritta nel filo: «oggi» domani sarebbe falso.
            (if (novita.dal != null && novita.al != null) ", ${fraGiorni(novita.dal, novita.al, vicino = false)}" else "")
        resto.isNotEmpty() -> (if (novita.nuove + frasi + impostazioni == 1L) "Aggiunta " else "Aggiunte ") + elenco(resto)
        novita.completate == 1L -> "Completata 1 voce che avevi già"
        else -> "Completate ${novita.completate.scritto()} voci che avevi già"
    }
}

private fun scriviCambi(db: SQLiteConnection, ricevuta: String, cambi: List<Cambio>) {
    db.execSQL("CREATE TABLE rimessa (ricevuta TEXT, chiave TEXT, prima TEXT, dopo TEXT)")
    db.prepare("INSERT INTO rimessa VALUES (?, ?, ?, ?)").use { s ->
        fun riga(vararg testi: String?) {
            s.reset()
            testi.forEachIndexed { i, testo -> if (testo == null) s.bindNull(i + 1) else s.bindText(i + 1, testo) }
            s.step()
        }
        riga(ricevuta, null, null, null)
        cambi.forEach { riga(ricevuta, it.chiave, it.prima, it.dopo) }
    }
}

private fun scriviFrasi(db: SQLiteConnection, frasi: List<Bozza.Contenuto>) {
    db.execSQL("CREATE TABLE frasi_rimesse (testo TEXT, allegati TEXT)")
    db.prepare("INSERT INTO frasi_rimesse VALUES (?, ?)").use { s ->
        frasi.forEach { s.reset(); s.bindText(1, it.testo); s.bindText(2, allegatiInTesto(it.allegati)); s.step() }
    }
}

private fun leggiFrasi(giornale: File): List<Bozza.Contenuto> {
    val db = BundledSQLiteDriver().open(giornale.path)
    try {
        // Un giornale scritto da una versione di prima non ce l'ha.
        db.execSQL("CREATE TABLE IF NOT EXISTS frasi_rimesse (testo TEXT, allegati TEXT)")
        return db.prepare("SELECT testo, allegati FROM frasi_rimesse").use { s ->
            buildList { while (s.step()) add(Bozza.Contenuto(s.getText(0), allegatiDaTesto(s.getText(1)))) }
        }
    } finally {
        db.close()
    }
}

private fun leggiCambi(giornale: File, ricevuta: String): List<Cambio>? {
    val db = BundledSQLiteDriver().open(giornale.path)
    try {
        db.prepare("SELECT chiave, prima, dopo FROM rimessa WHERE ricevuta = ?").use { s ->
            s.bindText(1, ricevuta)
            if (!s.step()) return null
            return buildList { while (s.step()) add(Cambio(s.getText(0), if (s.isNull(1)) null else s.getText(1), s.getText(2))) }
        }
    } finally {
        db.close()
    }
}

/** Conta e firma ciò che passa, per sapere poi se il file riletto è lo stesso. */
private class Contati(sotto: OutputStream) : FilterOutputStream(sotto) {
    private val firma = MessageDigest.getInstance("SHA-256")
    var byte = 0L
        private set

    fun impronta(): ByteArray = firma.digest()

    override fun write(b: Int) = write(byteArrayOf(b.toByte()), 0, 1)

    override fun write(b: ByteArray, off: Int, len: Int) {
        out.write(b, off, len)
        firma.update(b, off, len)
        byte += len
    }
}

private val perServizi = HashMap<Servizi, Lavori>()

/** Uno per app: le tre schermate, le azioni e la pagina di Filo guardano gli stessi lavori. */
internal val Servizi.lavoriSuiDati: Lavori get() = synchronized(perServizi) { perServizi.getOrPut(this) { Lavori(this) } }
