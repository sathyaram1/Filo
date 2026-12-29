package red.filo.app.aree.browser

import android.util.Log
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.PaginaBreve
import red.filo.app.comune.archivio.RigaCampi
import red.filo.app.comune.archivio.RigaGiornoPagine
import red.filo.app.comune.archivio.RigaPagina
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.pulito

/** Le pagine viste, nell'archivio e nel filo, un giorno per riga. Di una pagina in incognito qui non passa niente. */
class Ricordo(
    private val servizi: Servizi,
    private val ambito: CoroutineScope,
    private val aperta: (Long) -> Boolean,
    /** Tolta dal filo, una pagina ancora aperta ci tornerebbe da sé. */
    private val chiudi: (Long) -> Unit,
    private val adesso: () -> Long,
) {
    private val tabella by lazy { servizi.archivio.pagine() }

    /** Le scritture in fila, nell'ordine in cui sono nate: una pagina lasciata non deve arrivare dopo quella nuova. */
    private val uno = Mutex()
    private val scritti = mutableMapOf<String, CosaNelFilo.Gruppo>()

    private fun fai(cosa: suspend () -> Unit) = ambito.launch {
        uno.withLock {
            try {
                cosa()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("Filo", "Le pagine viste: ${e.javaClass.simpleName}")
            }
        }
    }

    fun riga(id: Long, indirizzo: String, titolo: String, testo: String, punto: Punto, storia: List<String>, delicata: Boolean): RigaPagina {
        val ora = adesso()
        return RigaPagina(id, ora, giornoDi(ora), indirizzo, sitoDi(indirizzo), titolo.pulito().ifBlank { sitoDi(indirizzo) }, testo, punto.inTesto(), JSONArray(storia).toString(), delicata)
    }

    fun metti(riga: RigaPagina) = fai { scrivi(riga) }

    private suspend fun scrivi(riga: RigaPagina) {
        val prima = tabella.leggi(riga.id)?.giorno
        tabella.metti(riga)
        val doppie = tabella.doppie(riga.indirizzo, riga.id).filterNot(aperta)
        val giorni = doppie.mapNotNull { id -> tabella.leggi(id)?.giorno.also { tabella.togli(id) } }
        (giorni + listOfNotNull(prima) + riga.giorno).distinct().forEach { nelFilo(it) }
    }

    /** La pagina aperta è andata avanti: quella di prima resta fra le viste con un numero suo, e il modulo a metà la segue. */
    fun lascia(vecchia: RigaPagina, nuovo: Long, conICampi: Boolean) = fai {
        val campi = tabella.campi(vecchia.id)
        tabella.togliCampi(vecchia.id)
        tabella.togli(vecchia.id)
        if (conICampi && campi != null) tabella.mettiCampi(campi.copy(pagina = nuovo))
        scrivi(vecchia.copy(id = nuovo))
    }

    /** Nullo: niente è più a metà. */
    fun campi(id: Long, scritti: String?) = fai { if (scritti == null) tabella.togliCampi(id) else tabella.mettiCampi(RigaCampi(id, adesso(), scritti)) }

    suspend fun leggi(id: Long): Pair<RigaPagina, String?>? = uno.withLock { tabella.leggi(id)?.let { it to tabella.campi(id)?.campi } }

    suspend fun conIndirizzo(indirizzo: String): RigaPagina? = tabella.conIndirizzo(indirizzo)

    val aMeta: Flow<List<PaginaBreve>> get() = tabella.aMeta()
    fun ultime(quante: Int): Flow<List<PaginaBreve>> = tabella.ultime(quante)
    fun delGiorno(giorno: String): Flow<List<PaginaBreve>> = tabella.delGiorno(giorno)

    // --- Togliere e rimettere ---

    /** Una pagina tolta, intera: «Rimetti» la riporta col suo testo e i suoi campi. */
    class Tolta internal constructor(internal val riga: RigaPagina, internal val campi: RigaCampi?)

    suspend fun togli(id: Long): Tolta? = uno.withLock {
        val riga = tabella.leggi(id) ?: return@withLock null
        val tolta = Tolta(riga, tabella.campi(id))
        chiudi(id)
        tabella.togli(id)
        tabella.togliCampi(id)
        nelFilo(riga.giorno)
        tolta
    }

    fun rimetti(tolta: Tolta) = fai {
        tabella.metti(tolta.riga)
        tolta.campi?.let { tabella.mettiCampi(it) }
        nelFilo(tolta.riga.giorno)
    }

    /** I testi lasciati a metà durano una settimana. */
    fun togliICampiVecchi() = fai { tabella.togliCampiVecchi(adesso() - SETTIMANA) }

    private suspend fun nelFilo(giorno: String) {
        val righe = tabella.delGiorno(giorno).first()
        val evento = tabella.giorni().find { it.giorno == giorno }?.evento
        if (righe.isEmpty()) {
            scritti -= giorno
            if (evento != null) { tabella.scriviGiorno(RigaGiornoPagine(giorno)); servizi.filo.togli(evento) }
            return
        }
        val gruppo = CosaNelFilo.Gruppo(titoloDelGiorno(righe), righe.size, emptyList(), riferimento = giorno, schermata = Browser.GIORNO, soloQui = true)
        if (evento != null && scritti[giorno] == gruppo) return
        scritti[giorno] = gruppo
        if (evento == null || !servizi.filo.aggiorna(evento, gruppo)) tabella.scriviGiorno(RigaGiornoPagine(giorno, servizi.filo.aggiungi(gruppo).id))
    }

    /** «Togli dal filo» sulla riga di un giorno toglie le sue pagine, e «Rimetti» le riporta: chi mostra il filo di qui non sa niente. */
    suspend fun seguiIlFilo() {
        val tolti = mutableMapOf<Long, Pair<String, List<Tolta>>>()
        servizi.filo.flusso(ULTIMI).conflate().collect { eventi ->
            uno.withLock {
                for (g in tabella.giorni()) {
                    val evento = g.evento ?: continue
                    if (eventi.any { it.id == evento } || servizi.filo.leggi(evento) != null) continue
                    val pagine = tabella.intere(g.giorno).filterNot { aperta(it.id) }.map { Tolta(it, tabella.campi(it.id)) }
                    pagine.forEach { tabella.togli(it.riga.id); tabella.togliCampi(it.riga.id) }
                    tabella.scriviGiorno(RigaGiornoPagine(g.giorno))
                    scritti -= g.giorno
                    tolti[evento] = g.giorno to pagine
                }
                for (e in tolti.keys.filter { id -> eventi.any { it.id == id } }) {
                    val (giorno, pagine) = tolti.remove(e) ?: continue
                    pagine.forEach { p -> tabella.metti(p.riga); p.campi?.let { tabella.mettiCampi(it) } }
                    // Intanto ne era nata un'altra per lo stesso giorno: ne resta una.
                    tabella.giorni().find { it.giorno == giorno }?.evento?.let { servizi.filo.togli(it) }
                    tabella.scriviGiorno(RigaGiornoPagine(giorno, e))
                    scritti -= giorno
                    nelFilo(giorno)
                }
            }
        }
    }

    companion object {
        private const val SETTIMANA = 7 * 24 * 3_600_000L
        private const val ULTIMI = 200

        fun giornoDi(quando: Long): String = Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault()).toLocalDate().toString()

        /** Una pagina delicata si conta, e non si nomina. */
        internal fun titoloDelGiorno(righe: List<PaginaBreve>): String {
            val nomi = righe.filterNot { it.delicata }.map { breve(it.titolo) }.distinct()
            return when {
                righe.size == 1 -> nomi.firstOrNull()?.let { "Pagina vista: $it" } ?: "1 pagina"
                nomi.isEmpty() -> "${righe.size} pagine"
                nomi.size == 1 -> "${righe.size} pagine, fra cui ${nomi[0]}"
                else -> "${righe.size} pagine, fra cui ${nomi[0]} e ${nomi[1]}"
            }
        }

        private fun breve(titolo: String) = if (titolo.length <= 40) titolo else titolo.take(39).trimEnd() + "…"

        internal fun indirizzi(storia: String?): List<String> =
            storia?.let { runCatching { JSONArray(it).run { List(length()) { i -> getString(i) } } }.getOrNull() }.orEmpty().filter(::eWeb)

        /** Quanti campi, e quanti file. */
        internal fun quantiCampi(campi: String): Pair<Int, Int> = runCatching { JSONObject(campi).run { getJSONArray("campi").length() to optInt("file") } }.getOrDefault(0 to 0)

        internal fun testiDeiCampi(campi: String): String =
            runCatching { JSONObject(campi).getJSONArray("campi").run { List(length()) { getJSONObject(it).getString("v") } } }.getOrDefault(emptyList()).filter { it.length > 1 }.joinToString("\n")
    }
}
