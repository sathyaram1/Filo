package red.filo.app.aree.casa

import android.content.SharedPreferences
import androidx.core.content.edit
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove.RIGA
import red.filo.app.comune.archivio.RigaScelta.Gesto.RIFIUTATA
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.perLaRiga

/**
 * Ciò che la riga dice adesso: una [proposta], o la risposta a un gesto appena fatto, che passa da sola e non si conta. La
 * spiegazione di una proposta la porta con sé: mandarla via è dire di no a quella.
 */
data class NellaRiga(val testo: String, val proposta: Proposta? = null, val alTocco: (suspend () -> Unit)? = null)

/** Quale proposta si dice adesso. [finiti]: i problemi mandati via che poi sono passati, e che se tornano sono un'altra volta. */
fun daDire(proposte: List<Proposta>, rifiuti: List<RigaScelta>, finiti: Set<String>, adesso: Long): Proposta? = proposte.filter { p ->
    val no = rifiuti.filter { it.scelta == RIFIUTATA && it.tipo == p.tipo }
    val questa = no.filter { it.cosa == p.chiave }
    no.size < RIFIUTI && (questa.isEmpty() || when (p.ordine) {
        Ordine.FILO_NON_RISPONDE -> p.chiave in finiti
        Ordine.PRIMO_AVVIO -> questa.maxOf { it.quando } < adesso - 7 * GIORNO
        Ordine.ADESSO, Ordine.SCADE, Ordine.PER_TE, Ordine.AGGIORNAMENTO -> false
    })
}.perLaRiga(adesso).firstOrNull()

private const val RIFIUTI = 2

/** La riga sopra le quattro app: una cosa per volta, nell'ordine del 6.7, e il ricordo di ciò che l'utente ha mandato via. */
@OptIn(ExperimentalCoroutinesApi::class, FlowPreview::class)
class LaRiga(private val servizi: Servizi, private val ricordo: SharedPreferences, private val adesso: () -> Long) {
    private val scelte get() = servizi.archivio.scelte()
    private val avviso = MutableStateFlow<NellaRiga?>(null)
    private val sveglia = MutableStateFlow(0)
    private val finiti = MutableStateFlow(ricordo.getStringSet(FINITI, null).orEmpty().toSet())

    /** Un'area che si inceppa, o che ci mette, non deve zittire le altre. */
    private val proposte: Flow<List<Proposta>> = flow {
        val tutte = servizi.aree.proposte.map { fonte -> fonte.proposte.onStart { emit(emptyList()) }.catch { emit(emptyList()) } }
        (if (tutte.isEmpty()) flowOf(emptyList()) else combine(tutte) { it.toList().flatten() }).collect(::emit)
    }

    private val proposta: Flow<Proposta?> = combine(proposte, scelte.di(RIGA), finiti, sveglia) { p, no, finiti, _ -> Triple(p, no, finiti) }
        .transformLatest { (tutte, no, finiti) ->
            while (true) {
                val ora = adesso()
                emit(daDire(tutte, no, finiti, ora))
                delay((tutte.mapNotNull { it.scade }.filter { it > ora }.minOrNull() ?: break) - ora)
            }
        }

    val riga: Flow<NellaRiga?> = combine(avviso, proposta) { avviso, proposta -> avviso ?: proposta?.let { NellaRiga(it.testo, it, it.alTocco) } }
        .distinctUntilChangedBy { it?.let { r -> r.testo to r.proposta?.chiave } }

    /** Col telefono in tasca il tempo di un'attesa non scorre: tornando in casa si riguardano le scadenze. */
    fun riguarda() = sveglia.update { it + 1 }

    fun avvia() {
        servizi.ambito.launch {
            // Dieci secondi di silenzio: una fonte che si riprende da sola non fa di un problema due problemi.
            proposte.debounce(10.seconds).collect { tutte ->
                val mandati = scelte.di(RIGA).first().map { it.cosa }.toSet()
                val passati = mandati - tutte.map { it.chiave }.toSet()
                scriviFiniti { it + passati }
            }
        }
    }

    /** Dice una frase per [quanto] millisecondi, poi torna ciò che c'era. [di]: la proposta che la frase spiega. */
    fun avvisa(testo: String, quanto: Long = 10_000, di: Proposta? = null, alTocco: (suspend () -> Unit)? = null) {
        val questo = NellaRiga(testo, di, alTocco)
        avviso.value = questo
        servizi.ambito.launch {
            delay(quanto)
            avviso.compareAndSet(questo, null)
        }
    }

    fun zittisci() { avviso.value = null }

    suspend fun mandaVia(cosa: NellaRiga) {
        val proposta = cosa.proposta ?: return zittisci()
        proposta.alVia?.let { return it() }
        rifiuta(proposta, 1)
    }

    /** «Non dirmelo più». */
    suspend fun maiPiu(proposta: Proposta) = rifiuta(proposta, RIFIUTI)

    private suspend fun rifiuta(proposta: Proposta, volte: Int) {
        val prima = scelte.di(RIGA).first().count { it.scelta == RIFIUTATA && it.tipo == proposta.tipo }
        if (prima < RIFIUTI) {
            scriviFiniti { it - proposta.chiave }
            repeat(volte) { scelte.aggiungi(RigaScelta(quando = adesso(), dove = RIGA, scelta = RIFIUTATA, cosa = proposta.chiave, tipo = proposta.tipo)) }
        }
        // Dopo il no, e non prima: sotto la spiegazione ricomparirebbe per un attimo la proposta.
        avviso.update { it?.takeIf { a -> a.proposta?.chiave != proposta.chiave } }
        if (prima >= RIFIUTI) return
        if (prima + volte >= RIFIUTI) servizi.filo.aggiungi(CosaNelFilo.Azione("Non ti dico più cose come «${proposta.testo}»", Disfa(ProposteSpente.NOME, proposta.tipo, RIMETTI)))
    }

    private fun scriviFiniti(come: (Set<String>) -> Set<String>) {
        finiti.update(come)
        ricordo.edit { putStringSet(FINITI, finiti.value) }
    }

    private companion object {
        const val FINITI = "problemi_finiti"
    }
}

/** Il «Rimetti» di un tipo di proposta spento, e la stessa cosa chiesta a parole. */
class ProposteSpente(private val servizi: Servizi) : Azione {
    override val nome = NOME
    override val descrizione = "Fa tornare nella riga della casa tutti i suggerimenti che l'utente aveva mandato via"
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = "Far tornare i suggerimenti che hai mandato via"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val spenti = servizi.archivio.scelte().di(RIGA).first().mapNotNull { it.tipo }.distinct()
        spenti.forEach { servizi.archivio.scelte().togliRifiuti(it) }
        return if (spenti.isEmpty()) EsitoAzione.NonRiuscita("Non hai mandato via nessun suggerimento") else EsitoAzione.Fatta("I suggerimenti mandati via possono tornare")
    }

    override suspend fun annulla(ricevuta: String): Boolean {
        servizi.archivio.scelte().togliRifiuti(ricevuta)
        return true
    }

    companion object {
        const val NOME = "proposte_spente"
    }
}
