package red.filo.app.aree.riquadro

import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import android.provider.CalendarContract
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.core.net.toUri
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Calendario
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.RiquadroInCasa
import red.filo.app.comune.contratti.RiquadroInCasa.Dove
import red.filo.app.comune.esegui
import red.filo.app.comune.TelefonoVero

/** Il riquadro che c'è, e ogni cosa che lo cambia. */
internal class Riquadri(val servizi: Servizi, val adesso: () -> Long, fonti: () -> Fonti) : RiquadroInCasa, FonteDiProposte {
    val fonti by lazy(fonti)
    val calendario = Calendario(servizi)
    val componi = Componi(servizi, adesso)
    private val impostazioni get() = servizi.impostazioni

    /** [descrizione] nulla con [rovinato] vero: ce n'era uno, e non si legge. */
    data class Stato(val descrizione: Descrizione? = null, val rovinato: Boolean = false)

    private fun letto(json: String) = if (json.isEmpty()) Stato() else runCatching { Stato(leggiDescrizione(json)) }.getOrElse { Stato(rovinato = true) }

    // Il primo valore si legge subito: il riquadro compare insieme alla casa, senza spingere niente dopo.
    val stato: StateFlow<Stato> = impostazioni.flusso(Riquadro.DESCRIZIONE).map(::letto).stateIn(servizi.ambito, SharingStarted.Eagerly, letto(impostazioni.leggi(Riquadro.DESCRIZIONE)))

    /** Riletto adesso: [stato] arriva un attimo dopo una scrittura. */
    val attuale: Descrizione? get() = letto(impostazioni.leggi(Riquadro.DESCRIZIONE)).descrizione

    private fun posto(s: Stato, dove: Dove) = dove.takeIf { s.descrizione != null }
    override val dove: StateFlow<Dove?> = combine(stato, impostazioni.flusso(Riquadro.DOVE), ::posto)
        .stateIn(servizi.ambito, SharingStarted.Eagerly, posto(stato.value, impostazioni.leggi(Riquadro.DOVE)))

    override val proposte: Flow<List<Proposta>> = stato.map { s ->
        if (!s.rovinato) emptyList() else listOf(
            Proposta("riquadro rovinato", "riquadro.rovinato", "Il riquadro di casa si è rovinato · Toglilo", "La sua descrizione non si legge più, e la casa non lo mostra. Per rifarlo scrivi a Filo cosa ci vuoi.", Proposta.Ordine.FILO_NON_RISPONDE, evidenza = "Toglilo") {
                impostazioni.azzera(Riquadro.DESCRIZIONE)
            },
        )
    }

    private fun scrivi(d: Descrizione?) {
        if (d == null) return impostazioni.azzera(Riquadro.DESCRIZIONE)
        impostazioni.scrivi(Riquadro.DESCRIZIONE, d.inJson().toString())
        d.parti.firstNotNullOfOrNull { it.cosa as? Cosa.Meteo }?.let { impostazioni.scrivi(Riquadro.CITTA, "${it.citta} (${it.lat}, ${it.lon})") }
    }

    /** L'ha visto e lo vuole: al posto di quello di prima, che «Annulla» rimette. */
    suspend fun metti(d: Descrizione) {
        val prima = stato.value.descrizione
        scrivi(d)
        servizi.filo.aggiungi(CosaNelFilo.Azione("Messo in casa il riquadro «${d.nome}»", Disfa(MettiRiquadro.NOME, ricevuta(prima, d)), tocco = guarda(d, "Guardalo")))
    }

    /** Dal menu: la riga con «Rimetti» la scrive qui, mentre chiesto a Filo la scrive chi esegue l'azione. */
    suspend fun togli() {
        val azione = servizi.aree.azioni.first { it is TogliRiquadro }
        servizi.esegui(azione, JSONObject(), daFuori = false)
    }

    fun toglieSolo() = scrivi(null)

    /** Quello di [prima] torna, se in casa c'è ancora [dopo]: un cambio fatto intanto non si perde. */
    fun ricevuta(prima: Descrizione?, dopo: Descrizione?): String = JSONObject().putOpt("prima", prima?.inJson()).putOpt("dopo", dopo?.inJson()).toString()
    private fun lette(ricevuta: String) = JSONObject(ricevuta).let { r -> r.optJSONObject("prima")?.let(::leggiDescrizione) to r.optJSONObject("dopo")?.let(::leggiDescrizione) }
    fun siDisfa(ricevuta: String): Boolean = runCatching { lette(ricevuta) }.getOrNull()?.let { (_, dopo) -> stato.value.descrizione.let { a -> if (dopo == null) a == null else a?.comE(dopo) == true } } == true
    fun disfa(ricevuta: String): Boolean = siDisfa(ricevuta).also { if (it) scrivi(lette(ricevuta).first) }

    fun segna(riga: Int, posto: Int, quale: Int) { attuale?.let { scrivi(it.segna(riga, posto, quale)) } }

    fun sposta(dove: Dove) { impostazioni.scrivi(Riquadro.DOVE, dove) }
    override fun eLui(cosa: CosaTrascinabile) = cosa.origine === this
    override fun lasciata(cosa: CosaTrascinabile, dove: Dove) { if (eLui(cosa)) sposta(dove) }

    /** [scritto]: ciò che ci si legge adesso. Trascinato sulla barra, Filo vede quello. */
    fun trascinabile(d: Descrizione, scritto: String) = CosaTrascinabile(d.nome, Allegato.Testo("Il riquadro di casa «${d.nome}»:\n$scritto"), origine = this)

    /** Le cose chieste che nessuna parte sa mostrare, dalla più chiesta. Restano sul telefono. */
    fun mancanti(): List<Pair<String, Int>> = runCatching { JSONObject(impostazioni.leggi(Riquadro.MANCANTI)).let { o -> o.keys().asSequence().map { it to o.getInt(it) }.toList() } }.getOrDefault(emptyList()).sortedByDescending { it.second }
    fun segnaMancanti(quali: List<String>) {
        if (quali.isEmpty()) return
        val conti = mancanti().toMap().toMutableMap()
        quali.forEach { conti.merge(it.lowercase(), 1, Int::plus) }
        impostazioni.scrivi(Riquadro.MANCANTI, JSONObject(conti.entries.sortedByDescending { it.value }.take(MANCANTI_RICORDATE).associate { it.key to it.value }).toString())
    }

    @Composable
    override fun Disegno(modifier: Modifier) = RiquadroVivo(this, modifier)

    // --- Dove porta un tocco ---

    fun apri(cosa: Cosa, evento: Long?) {
        when (cosa) {
            is Cosa.Ora -> vai(Intent(AlarmClock.ACTION_SHOW_ALARMS))
            is Cosa.Data, is Cosa.Conto -> vai(Intent(Intent.ACTION_VIEW, CalendarContract.CONTENT_URI.buildUpon().appendPath("time").appendPath("${adesso()}").build()))
            is Cosa.Impegno -> if (evento != null) calendario.apri(evento) else apri(Cosa.Data(), null)
            is Cosa.Meteo -> vai(Intent(Intent.ACTION_VIEW, "https://www.yr.no/en/forecast/daily-table/${cosa.lat},${cosa.lon}".toUri()))
            Cosa.Batteria -> vai(Intent(Intent.ACTION_POWER_USAGE_SUMMARY))
            is Cosa.Quotazione -> vai(Intent(Intent.ACTION_VIEW, (if (cosa.di in CRIPTO) "https://www.coinbase.com/converter/${cosa.di.lowercase()}/${cosa.valuta.lowercase()}" else "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html").toUri()))
            is Cosa.Testo, is Cosa.Passi -> Unit
        }
    }

    private fun vai(intento: Intent) {
        if (runCatching { servizi.contesto.startActivity(intento.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isFailure)
            servizi.ambito.launch { TelefonoVero(servizi.contesto).dici("Su questo telefono non c'è un'app che lo apre") }
    }

    companion object {
        private const val MANCANTI_RICORDATE = 50
        fun ricordo(contesto: Context) = contesto.getSharedPreferences("riquadro", Context.MODE_PRIVATE)
    }
}
