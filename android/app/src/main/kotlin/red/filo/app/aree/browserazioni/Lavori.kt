package red.filo.app.aree.browserazioni

import android.util.Log
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoPermesso

/** Il compito di adesso, uno alla volta: chi lo comincia, chi lo guarda da fuori, e cosa ne resta se Android chiude Filo. */
internal class Lavori(val servizi: Servizi, val attrezzi: Attrezzi, private val nella: NellaPagina) {
    private val ambito = CoroutineScope(servizi.ambito.coroutineContext + attrezzi.dove)
    private val corrente = MutableStateFlow<Compito?>(null)
    private var giro: Job? = null

    /** Il compito va avanti con Filo chiuso: vedi [ContinuaDaFuori]. */
    val daFuori = MutableStateFlow(false)

    @OptIn(ExperimentalCoroutinesApi::class)
    val sotto: Flow<Map<Long, SottoIlMessaggio>> = corrente.flatMapLatest { c -> c?.sotto?.map { s -> if (s == null) emptyMap() else mapOf(c.evento to s) } ?: flowOf(emptyMap()) }

    /** Lascia ciò che non è partito, e scrive la riga di com'è andata. */
    private class BastaCosi : CancellationException("basta così")

    fun ferma(): Boolean = corrente.value?.also { giro?.cancel(BastaCosi()) } != null

    /** → cosa non va, o niente se è partito. */
    suspend fun comincia(richiesta: Compito.Richiesto): String? = withContext(attrezzi.dove) {
        val guidate = servizi.aree.pagineGuidate ?: return@withContext "Qui le pagine non si aprono"
        if (corrente.value?.siLascia == false) return@withContext "Sto già lavorando su ${corrente.value?.sito}. Fermami lì, o aspetta che finisca"
        if (richiesta.indirizzo == null && guidate.davanti() == null) return@withContext "Non ho una pagina davanti: dimmi su quale sito"
        if (ferma()) giro?.join()
        val evento = servizi.filo.aggiungi(CosaNelFilo.Gruppo("Filo lavora su un sito", 0, emptyList())).id
        val compito = Compito(servizi, attrezzi, guidate, nella, evento, richiesta, ::segna, { ferma() })
        corrente.value = compito
        segna(compito)
        giro = ambito.launch { fai(compito) }
        null
    }

    /** Ciò che l'utente ha scritto per il compito di adesso, vedi [Compito.rispondi]. → cosa non va, o niente se va avanti. */
    suspend fun rispondi(parole: String, capito: String, puliti: Boolean): String? = withContext(attrezzi.dove) { corrente.value.let { if (it == null) NIENTE else it.rispondi(parole, capito, puliti) } }

    private suspend fun fai(compito: Compito) {
        val guardia = ambito.launch { guardaDaFuori(compito) }
        var come: Finito? = null
        try {
            compito.lavora()
        } catch (e: Finito) {
            come = e
        } catch (_: BastaCosi) {
            come = Finito(perche = "Mi hai fermato")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w("Filo", "Il compito si è rotto", e)
            come = Finito(perche = "Non ci sono riuscito")
        } finally {
            withContext(NonCancellable) {
                guardia.cancel()
                come?.let { compito.chiudi(it); servizi.impostazioni.scrivi(BrowserAzioni.IN_CORSO, "") }
                if (corrente.value === compito) corrente.value = null
            }
        }
    }

    /** Chi esce da Filo lo ritrova al lavoro per un po', e una notifica lo dice finché dura. */
    private suspend fun guardaDaFuori(compito: Compito) {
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
