package red.filo.app.aree.filo

import androidx.compose.runtime.mutableStateMapOf
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.retryWhen
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.componenti.Ambiente
import red.filo.app.comune.componenti.perSegnalare
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.Tratto
import red.filo.app.comune.segui

/** Quanti eventi stanno pronti prima e dopo il punto che si guarda. */
internal const val PASSO = 100

/** Ciò che è stato tolto e si può ancora rimettere: vive solo qui, l'archivio l'ha già cancellato. */
internal data class Tolta(val eventi: List<Evento>, val frase: RigaFrase? = null, val rimessa: Boolean = false)

/** Ciò che del filo resta quando la schermata si ridisegna: l'ultimo pezzo già letto, le cose tolte, gli annullamenti in corso. */
internal class StatoDelFilo(private val servizi: Servizi) {
    /** Tenuto pronto mentre la casa è aperta: il gesto che apre il filo lo trova già qui. */
    val pronto: StateFlow<Tratto?> = servizi.filo.intorno(null, PASSO, 0)
        .retryWhen { _, _ -> delay(5_000); true }
        .stateIn(servizi.ambito, SharingStarted.Eagerly, null)

    /** Per id di ciò che sta al suo posto: la domanda, se con lei è andata la risposta. */
    val tolte = mutableStateMapOf<Long, Tolta>()
    val annulli = mutableStateMapOf<Long, Annullo>()

    enum class Annullo { IN_CORSO, NON_RIUSCITO }

    fun perSegnalare(cosa: CosaNelFilo, ambiente: Ambiente) = servizi.perSegnalare(cosa, ambiente)

    init {
        // Uscire vuol dire che sparisce davvero. Si guarda la pila e non lo schermo: spento, non si ridisegna niente.
        servizi.ambito.launch {
            servizi.navigazione.pila.map { pila -> pila.any { it.schermata == Navigazione.FILO } }.collect { dentro ->
                if (!dentro) { tolte.clear(); annulli.clear() }
            }
        }
    }

    /** Togliere, rimettere e segnare come annullata riscrivono la stessa cosa: insieme, l'ultima cancellerebbe le altre. */
    private val unoAllaVolta = Mutex()

    private fun inOrdine(fai: suspend () -> Unit) = servizi.ambito.launch { unoAllaVolta.withLock { fai() } }

    /** Una domanda si porta via le sue risposte, che la rivelerebbero, e se aspettava la rete non parte più. */
    fun togli(chi: Long) = inOrdine {
        val domanda = servizi.filo.leggi(chi)?.cosa is CosaNelFilo.Domanda
        // Prima di tutto il resto: chi le sta rispondendo si ferma quando non la trova più, e la porterebbe via lui.
        val attesa = if (domanda) servizi.archivio.frasi().prendi(chi) else null
        // Si rilegge: una risposta che sta arrivando è già più lunga di quella che si vede.
        val eventi = servizi.filo.intorno(chi, PASSO, PASSO).first().eventi
        val questo = eventi.find { it.id == chi } ?: return@inOrdine
        val risposte = if (domanda) domande(eventi).let { di -> eventi.filter { it.cosa is CosaNelFilo.Risposta && di[it.id]?.id == chi } } else emptyList()
        val insieme = listOf(questo) + risposte
        tolte[chi] = Tolta(insieme, attesa)
        insieme.forEach { servizi.filo.togli(it.id) }
    }

    fun rimetti(chi: Long) = inOrdine {
        val tolta = tolte[chi]?.takeUnless { it.rimessa } ?: return@inOrdine
        // Chi la scriveva si è fermato quando è stata tolta: rimessa, non arriva più altro.
        val eventi = tolta.eventi.map { e -> (e.cosa as? CosaNelFilo.Risposta)?.takeIf { !it.finita }?.let { e.copy(cosa = it.copy(finita = true)) } ?: e }
        tolte[chi] = tolta.copy(eventi = eventi, rimessa = true)
        eventi.forEach { servizi.filo.rimetti(it) }
        tolta.frase?.let { servizi.archivio.frasi().aggiungi(it) }
    }

    /** Le rimesse che l'archivio ha già ridato: da qui in poi vale la sua versione. */
    fun ritrovate(eventi: List<Evento>) {
        val rimesse = tolte.filterValues { it.rimessa }.ifEmpty { return }
        val ids = eventi.mapTo(HashSet()) { it.id }
        rimesse.forEach { (chi, tolta) -> if (tolta.eventi.all { it.id in ids }) tolte.remove(chi) }
    }

    /** Continua anche se si esce: un'azione a metà fra fatta e disfatta non si lascia. */
    fun annulla(id: Long) {
        if (annulli[id] == Annullo.IN_CORSO) return
        annulli[id] = Annullo.IN_CORSO
        servizi.ambito.launch {
            val esito = servizi.filo.annulla(id)
            if (esito == EsitoAnnulla.ANNULLATA) unoAllaVolta.withLock { segnaAnnullata(id) }
            if (esito == EsitoAnnulla.NON_RIUSCITA) annulli[id] = Annullo.NON_RIUSCITO else annulli.remove(id)
        }
    }

    /** Una parola di una riga, toccata: come «Annulla», continua anche se si esce. */
    fun segui(id: Long, seguito: Seguito) { servizi.ambito.launch { servizi.segui(id, seguito) } }

    /** Tolta mentre la si disfaceva, l'archivio non aveva più dove scriverlo: rimessa, tornerebbe come ancora fatta. */
    private suspend fun segnaAnnullata(id: Long) {
        fun Evento.annullata() = (cosa as? CosaNelFilo.Azione)?.takeIf { this.id == id && !it.annullata }?.let { copy(cosa = it.copy(annullata = true)) }
        tolte[id]?.let { tolta -> tolte[id] = tolta.copy(eventi = tolta.eventi.map { it.annullata() ?: it }) }
        servizi.filo.intorno(id, 1, 0).first().eventi.firstNotNullOfOrNull { it.annullata() }?.let { servizi.filo.aggiorna(id, it.cosa) }
    }
}
