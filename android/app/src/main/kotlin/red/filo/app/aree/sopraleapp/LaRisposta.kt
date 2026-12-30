package red.filo.app.aree.sopraleapp

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.menuDelMessaggio
import red.filo.app.comune.componenti.menuDelPezzo
import red.filo.app.comune.componenti.perSegnalare
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.segui

/** L'ultima domanda mandata da [apertura] in poi, con la sua risposta e ciò che ha fatto fare. */
@Composable
internal fun discorso(servizi: Servizi, apertura: Long): State<Discorso?> = remember(apertura) {
    servizi.filo.flusso(ULTIMI).map { eventi ->
        val domanda = eventi.lastOrNull { it.cosa is CosaNelFilo.Domanda && it.quando >= apertura } ?: return@map null
        Discorso(domanda, eventi.filter { e ->
            when (val cosa = e.cosa) {
                is CosaNelFilo.Risposta -> cosa.domanda == domanda.id
                is CosaNelFilo.Azione -> cosa.domanda == domanda.id
                else -> false
            }
        })
    }.catch { emit(null) }
}.collectAsState(null)

/** Una domanda può far fare molte cose, e intanto arrivano notifiche: più di così in un discorso solo non ce ne stanno. */
private const val ULTIMI = 100

/** Ciò che si è tolto dal filo da qui, finché lo si può rimettere. [frase]: se aspettava la rete. */
internal class Tolte(private val eventi: List<Evento>, private val frase: RigaFrase?) {
    fun rimetti(servizi: Servizi) = servizi.ambito.launch {
        eventi.forEach { e ->
            // Chi la scriveva si è fermato quando è stata tolta: non arriva più altro.
            val cosa = e.cosa
            servizi.filo.rimetti(if (cosa is CosaNelFilo.Risposta) e.copy(cosa = cosa.copy(finita = true)) else e)
        }
        frase?.let { servizi.archivio.frasi().aggiungi(it) }
    }
}

/** Come nel filo. La domanda si legge finché non c'è risposta, o se sotto dice qualcosa: poi conta il risultato. */
@Composable
internal fun LaRisposta(servizi: Servizi, discorso: Discorso, tolte: (Tolte) -> Unit) {
    val stati by remember { (servizi.aree.domande?.stati ?: flowOf(emptyMap())).catch { emit(emptyMap()) } }.collectAsState(emptyMap())
    val (domanda, seguito) = discorso
    fun togli(evento: Evento) = servizi.ambito.launch {
        // Una domanda si porta via le sue risposte, che la rivelerebbero, e se aspettava la rete non parte più.
        val attesa = if (evento == domanda) servizi.archivio.frasi().prendi(evento.id) else null
        val insieme = if (evento == domanda) listOf(domanda) + seguito.filter { it.cosa is CosaNelFilo.Risposta } else listOf(evento)
        // Si rilegge: una risposta che sta arrivando è già più lunga di quella che si vede.
        val adesso = insieme.map { servizi.filo.leggi(it.id) ?: it }
        adesso.forEach { servizi.filo.togli(it.id) }
        tolte(Tolte(adesso, attesa))
    }
    Column {
        if (seguito.isEmpty() || stati[domanda.id] != null) key(domanda.id) { Messaggio(servizi, domanda, stati[domanda.id]) { togli(domanda) } }
        seguito.forEach { evento -> key(evento.id) { Messaggio(servizi, evento, stati[evento.id]) { togli(evento) } } }
    }
}

private val ORA = DateTimeFormatter.ofPattern("HH:mm", Locale.ITALIAN)

@Composable
private fun Messaggio(servizi: Servizi, evento: Evento, sotto: SottoIlMessaggio?, togli: () -> Unit) {
    val contesto = LocalContext.current
    val quando = "Oggi, ${ORA.format(Instant.ofEpochMilli(evento.quando).atZone(ZoneId.systemDefault()))}"
    val ambiente = LocalAmbiente.current
    val menu = remember(evento, ambiente) { menuDelMessaggio(contesto, evento.cosa, quando, togli, segnala = servizi.perSegnalare(evento.cosa, ambiente)) }
    val menuDi = remember { { nome: String, pezzo: Allegato -> menuDelPezzo(contesto, nome, pezzo) } }
    val azione = evento.cosa as? CosaNelFilo.Azione
    var annullo by remember { mutableStateOf<EsitoAnnulla?>(null) }
    val siPuo by produceState(false, azione) {
        val disfa = azione?.disfa ?: return@produceState
        value = runCatching { servizi.aree.azioni.find { it.nome == disfa.azione }?.siAnnullaAncora(disfa.ricevuta) == true }.getOrDefault(false)
    }
    val nonRiuscita = annullo == EsitoAnnulla.NON_RIUSCITA
    MessaggioDelFilo(
        evento.cosa,
        stato = "Non sono riuscito ad annullarla: è rimasta com'era".takeIf { nonRiuscita },
        menu = menu,
        menuDi = menuDi,
        annulla = "Riprova".takeIf { nonRiuscita },
        siAnnulla = siPuo,
        sotto = sotto,
        alAnnulla = { servizi.ambito.launch { annullo = servizi.filo.annulla(evento.id) } },
        alSeguito = { servizi.ambito.launch { servizi.segui(evento.id, it) } },
    )
}
