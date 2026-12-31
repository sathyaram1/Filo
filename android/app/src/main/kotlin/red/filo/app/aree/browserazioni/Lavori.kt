package red.filo.app.aree.browserazioni

import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.lavoro.Attrezzi
import red.filo.app.comune.lavoro.Finito
import red.filo.app.comune.lavoro.Turno

/** Il compito di adesso in un sito: chi lo guarda da fuori, e cosa ne resta se Android chiude Filo. */
internal class Lavori(servizi: Servizi, attrezzi: Attrezzi, private val nella: NellaPagina) : Turno<Compito>(servizi, attrezzi) {
    /** Il compito va avanti con Filo chiuso: vedi [ContinuaDaFuori]. */
    val daFuori = MutableStateFlow(false)
    override val niente = NIENTE

    /** → cosa non va, o niente se è partito. */
    suspend fun comincia(richiesta: Compito.Richiesto): String? = withContext(attrezzi.dove) {
        val guidate = servizi.aree.pagineGuidate ?: return@withContext "Qui le pagine non si aprono"
        if (corrente.value?.siLascia == false) return@withContext "Sto già lavorando su ${corrente.value?.sito}. Fermami lì, o aspetta che finisca"
        if (richiesta.indirizzo == null && guidate.davanti() == null) return@withContext "Non ho una pagina davanti: dimmi su quale sito"
        libera()
        val evento = servizi.filo.aggiungi(CosaNelFilo.Gruppo("Filo lavora su un sito", 0, emptyList())).id
        val compito = Compito(servizi, attrezzi, guidate, nella, evento, richiesta, ::segna, { ferma() })
        segna(compito)
        parte(compito)
        null
    }

    override suspend fun finito(compito: Compito, come: Finito) { servizi.impostazioni.scrivi(BrowserAzioni.IN_CORSO, "") }

    /** Chi esce da Filo lo ritrova al lavoro per un po', e una notifica lo dice finché dura. */
    override suspend fun accanto(compito: Compito) {
        if (servizi.permessi.stato(Permesso.AVVISI) == StatoPermesso.MAI_CHIESTO) servizi.permessi.chiedi(Permesso.AVVISI)
        attrezzi.davanti.collectLatest { davanti ->
            if (davanti) return@collectLatest attrezzi.avvisi.togli()
            // Girando il telefono Filo sparisce per un attimo.
            delay(UN_ATTIMO)
            val quanto = servizi.impostazioni.leggi(BrowserAzioni.FUORI).minuti
            if (compito.inPausa) return@collectLatest
            // Non lavora: aspetta lui, ed è questo che deve leggere.
            compito.aspetta?.let { return@collectLatest attrezzi.avvisi.serve(compito.evento, it) }
            if (quanto == 0) return@collectLatest compito.ferma("Mi sono fermato quando sei uscito")
            if (!attrezzi.avvisi.ci()) return@collectLatest compito.ferma("Mi sono fermato quando sei uscito: senza il permesso di avvisarti non potrei dirti come va")
            daFuori.value = true
            try {
                attrezzi.avvisi.lavora(compito.evento, "Continuo a lavorare su ${compito.sito}, per $quanto minuti al massimo")
                delay(quanto.minutes)
                compito.ferma("Mi sono fermato: eri fuori da Filo da $quanto minuti")
            } finally {
                daFuori.value = false
                attrezzi.avvisi.smetti()
            }
        }
    }

    // ---- Se Android chiude Filo

    private fun segna(c: Compito) {
        val fatti = JSONArray(c.registro.partiti.map { it.frase })
        val r = c.richiesta
        servizi.impostazioni.scrivi(
            BrowserAzioni.IN_CORSO,
            JSONObject().put("sito", c.sito).put("fatti", fatti).put("sta", c.staPer).put("parole", r.parole).put("compito", r.compito).put("indirizzo", c.indirizzo).toString(),
        )
    }

    suspend fun raccontaLUltimo() {
        val scritto = servizi.impostazioni.leggi(BrowserAzioni.IN_CORSO).ifEmpty { return }
        servizi.impostazioni.scrivi(BrowserAzioni.IN_CORSO, "")
        val era = runCatching { JSONObject(scritto) }.getOrNull() ?: return
        val fatti = era.optJSONArray("fatti")?.let { f -> (0 until f.length()).map { f.getString(it) } }.orEmpty()
        val sta = era.optString("sta")
        val testo = listOfNotNull(
            "Filo si è chiuso mentre lavoravo su ${era.optString("sito")}",
            if (fatti.isEmpty()) null else "Prima ${fatti.joinToString("; ")}",
            if (sta.isEmpty()) null else "Stavo premendo $sta, e non so se è partito: controlla lì",
            if (fatti.isEmpty() && sta.isEmpty()) "Non avevo ancora mandato, pagato o cancellato niente" else null,
        ).joinToString(". ")
        val torna = LavoraNelSito.apri("", era.optString("indirizzo"))
        // Ricominciare rifarebbe ciò che forse è già partito.
        val ancora = LavoraNelSito.ricomincia(era.optString("parole"), era.optString("compito"), era.optString("indirizzo")).takeIf { fatti.isEmpty() && sta.isEmpty() }
        servizi.filo.aggiungi(CosaNelFilo.Azione(testo, tocco = torna, seguiti = listOfNotNull(ancora, torna), haLetto = true))
    }

    companion object {
        const val NIENTE = "Adesso non sto lavorando su nessun sito"
        private const val UN_ATTIMO = 1_500L
    }
}
