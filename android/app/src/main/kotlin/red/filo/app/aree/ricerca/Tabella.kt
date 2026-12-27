package red.filo.app.aree.ricerca

import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.database.ContentObserver
import android.os.UserHandle
import android.provider.ContactsContract
import android.util.Log
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** Ciò con cui si cerca in questo momento, già in memoria: si rifà da parte e si cambia in un colpo. */
class Pronto(val motore: Motore, val voci: List<VoceDiRicerca>, val abitudini: Abitudini)

/** Tiene la tabella della ricerca aggiornata in sottofondo, e pronta in memoria. Non sa cosa si sta scrivendo. */
class Tabella(private val servizi: Servizi, private val telefono: AppDelTelefono, private val adesso: () -> Long = System::currentTimeMillis) {
    private val _pronto = MutableStateFlow<Pronto?>(null)

    /** Nullo solo appena acceso, finché non si è letta la tabella di prima. */
    val pronto: StateFlow<Pronto?> = _pronto.asStateFlow()

    val persone get() = servizi.aree.fonti.filterIsInstance<FontePersone>().firstOrNull()?.persone.orEmpty()

    private val unoAllaVolta = Mutex()
    private val inAttesa = ConcurrentHashMap<String, Job>()

    /** Tutte le voci, anche quelle che in [Pronto] sono diventate una riga sola. */
    @Volatile
    private var tutte: List<VoceDiRicerca> = emptyList()

    @Volatile
    private var concessi: Pair<Boolean, Boolean>? = null
    private var guardaLePersone = false

    fun avvia() {
        servizi.ambito.launch { senzaFermarsi("la tabella") { ricarica() } }
        servizi.aree.fonti.forEach { aggiornaPresto(it.nome, tra = 0) }
        guardaIPermessi()
        telefono.ascolta(AlleApp())
        // Room avvisa anche di ciò che scrivono le altre aree: le loro fonti, le parole trovate dal modello, le notifiche.
        val tabelle = servizi.archivio.invalidationTracker
        servizi.ambito.launch { tabelle.createFlow("voci_di_ricerca", "parole", "uso_app").drop(1).collect { presto("tabella", CALMA) { ricarica() } } }
        servizi.ambito.launch { tabelle.createFlow("notifiche").drop(1).collect { aggiornaPresto(FonteChat.NOME) } }
        servizi.ambito.launch { servizi.filo.flusso(1).drop(1).collect { aggiornaPresto(FonteFilo.NOME) } }
    }

    /** Da chiamare ogni volta che si torna su Filo: un permesso si dà e si toglie anche da fuori, e così il posto di casa. */
    fun guardaIPermessi() {
        val adesso = (servizi.permessi.stato(Permesso.PERSONE) == StatoPermesso.DATO) to telefono.casa()
        val prima = concessi.also { concessi = adesso }
        if (adesso.first && !guardaLePersone) guardaLePersone = runCatching { servizi.contesto.contentResolver.registerContentObserver(ContactsContract.AUTHORITY_URI, true, AiContatti()) }.isSuccess
        if (prima != null && prima.first != adesso.first) aggiornaPresto(FontePersone.NOME, tra = 0)
        if (prima != null && prima.second != adesso.second) appCambiate(tra = 0)
    }

    suspend fun aggiorna(fonte: String) {
        senzaFermarsi("la fonte $fonte") { servizi.aree.fonti.find { it.nome == fonte }?.aggiorna(servizi.ricerca) }
        ricarica()
    }

    /** All'avvio finiscono quasi insieme: la memoria si rifà una volta per tutte. */
    fun aggiornaPresto(fonte: String, tra: Long = CALMA) = presto(fonte, tra) {
        servizi.aree.fonti.find { it.nome == fonte }?.aggiorna(servizi.ricerca)
        presto("tabella", 100) { ricarica() }
    }

    suspend fun ricarica() = unoAllaVolta.withLock {
        val abitudini = Abitudini(servizi.archivio.scelte().di(Dove.RICERCA).first(), servizi.archivio.uso().da(adesso() - 30 * UN_GIORNO), adesso())
        // Una pagina di un'area che non c'è non si apre: la sua riga non compare.
        val schermate = servizi.aree.schermate.map { it.nome }
        tutte = servizi.ricerca.leggi().filter { v -> v.apri.let { it !is Apertura.Schermata || it.nome in schermate } }
        val (voci, unite) = unisci(tutte)
        val uso = voci.associate { it.id to abitudini.quanto(it) + (unite[it.id]?.let(abitudini::quanto) ?: 0.0) }
        _pronto.value = Pronto(Motore(voci, uso, abitudini.nascoste), voci, abitudini)
    }

    /**
     * [frase] adesso porta a [voce], e a nessun'altra: è così che chi ha scelto male si corregge scegliendo ancora. Non è
     * ancora [pronto]: chi chiama ricarica.
     */
    suspend fun impara(frase: String, voce: VoceDiRicerca) {
        val parola = Parola(normalizza(frase), Origine.UTENTE)
        tutte.filter { parola in it.parole && it.id != voce.id }.forEach { servizi.ricerca.dimentica(it.fonte, it.chiave, parola.testo, Origine.UTENTE) }
        servizi.ricerca.impara(voce.fonte, voce.chiave, parola)
    }

    /** Le voci che stanno dentro quell'app: le sue scorciatoie e le sue chat. */
    fun dentro(pacchetto: String): List<VoceDiRicerca> = _pronto.value?.voci.orEmpty().filter { (it.apri as? Apertura.Scorciatoia)?.pacchetto == pacchetto }

    private fun appCambiate(tra: Long = CALMA) = listOf(FonteApp.NOME, FonteScorciatoie.NOME, FonteChat.NOME).forEach { aggiornaPresto(it, tra) }

    /** Molti avvisi insieme valgono uno solo, dopo un attimo di calma. */
    private fun presto(cosa: String, tra: Long, fai: suspend () -> Unit) {
        inAttesa.put(cosa, servizi.ambito.launch { delay(tra); senzaFermarsi(cosa, fai) })?.cancel()
    }

    /** Una fonte che si rompe non ferma le altre, né l'app: restano le righe di prima. */
    private suspend fun senzaFermarsi(cosa: String, fai: suspend () -> Unit) = try {
        fai()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("Ricerca", "Non aggiornata: $cosa", e)
        Unit
    }

    private inner class AlleApp : LauncherApps.Callback() {
        override fun onPackageAdded(pacchetto: String, chi: UserHandle) = appCambiate()
        override fun onPackageChanged(pacchetto: String, chi: UserHandle) {
            Icone.dimentica(pacchetto)
            appCambiate()
        }

        /** Con l'app se ne va ciò che si era imparato: rimessa, ricomincia. */
        override fun onPackageRemoved(pacchetto: String, chi: UserHandle) {
            val sue = tutte.filter { it.fonte in DELLE_APP && it.chiave.startsWith("$pacchetto/") }
            servizi.ambito.launch {
                senzaFermarsi("l'app tolta") {
                    for (v in sue) v.parole.filter { it.origine == Origine.UTENTE }.forEach { servizi.ricerca.dimentica(v.fonte, v.chiave, it.testo, Origine.UTENTE) }
                }
                appCambiate(tra = 0)
            }
        }

        override fun onPackagesAvailable(pacchetti: Array<String>, chi: UserHandle, sostituite: Boolean) = appCambiate()
        override fun onPackagesUnavailable(pacchetti: Array<String>, chi: UserHandle, sostituite: Boolean) = appCambiate()
        override fun onShortcutsChanged(pacchetto: String, scorciatoie: MutableList<ShortcutInfo>, chi: UserHandle) =
            listOf(FonteScorciatoie.NOME, FonteChat.NOME).forEach { aggiornaPresto(it) }
    }

    private inner class AiContatti : ContentObserver(null) {
        override fun onChange(daSe: Boolean) = aggiornaPresto(FontePersone.NOME)
    }

    companion object {
        private const val CALMA = 1_000L
        private val DELLE_APP = setOf(FonteApp.NOME, FonteScorciatoie.NOME, FonteChat.NOME)

        /**
         * Una persona e la sua chat sono una riga sola quando il legame è certo: stesso nome, che nessun altro ha, e la
         * persona si apre proprio in quell'app. → le voci, e da quale chat ha preso ognuna.
         */
        fun unisci(tutte: List<VoceDiRicerca>): Pair<List<VoceDiRicerca>, Map<String, VoceDiRicerca>> {
            val persone = tutte.filter { it.tipo == TipoDiVoce.PERSONA }.groupBy { normalizza(it.nome) }
            val chat = tutte.filter { it.tipo == TipoDiVoce.CHAT }.groupBy { normalizza(it.nome) to it.pacchetto }
            val unite = chat.mapNotNull { (chi, uguali) ->
                val persona = persone[chi.first]?.singleOrNull() ?: return@mapNotNull null
                val sua = uguali.singleOrNull() ?: return@mapNotNull null
                if ((persona.apri as? Apertura.Intento)?.uri?.contains("package=${chi.second};") == true) persona.id to sua else null
            }.toMap()
            val tolte = unite.values.mapTo(HashSet()) { it.id }
            return tutte.filter { it.id !in tolte }.map { v ->
                unite[v.id]?.let { c -> v.copy(peso = maxOf(v.peso, c.peso), parole = (v.parole + c.parole.filter { it.origine != Origine.NOME }).distinct()) } ?: v
            } to unite
        }

        private val VoceDiRicerca.pacchetto get() = when (val a = apri) {
            is Apertura.App -> a.pacchetto
            is Apertura.Scorciatoia -> a.pacchetto
            else -> null
        }
    }
}
