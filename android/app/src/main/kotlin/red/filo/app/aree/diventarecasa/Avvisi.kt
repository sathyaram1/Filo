package red.filo.app.aree.diventarecasa

import android.content.Context
import androidx.core.content.edit
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.transformLatest
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.PassoDiAvvio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta

/**
 * Ciò che quest'area dice nella riga: i problemi, poi i quattro passi del primo avvio, uno per volta. Una mandata via la
 * segna chi disegna la riga (`RigaScelta`); qui si legge, e non torna.
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal class Avvisi(
    private val servizi: Servizi,
    private val riserva: Riserva = Riserva(servizi.contesto),
    private val attivo: RestareAttivo = RestareAttivo(servizi.contesto),
    private val adesso: () -> Long = System::currentTimeMillis,
) : FonteDiProposte {
    private val file = servizi.contesto.getSharedPreferences("primo_avvio", Context.MODE_PRIVATE)

    /** Un ritorno alla base, da fuori o da un'altra schermata. */
    private val ritorni: Flow<Int> = combine(Ritorni.conta, servizi.navigazione.mosse) { fuori, dentro -> fuori + dentro }.distinctUntilChanged()

    private val mandateVia: Flow<Set<String>> by lazy {
        servizi.archivio.scelte().di(RigaScelta.Dove.RIGA)
            .map { righe -> righe.filter { it.scelta == RigaScelta.Gesto.RIFIUTATA }.map { it.cosa }.toSet() }.distinctUntilChanged()
    }

    override val proposte: Flow<List<Proposta>> = flow {
        emitAll(combine(problemi(), passi()) { problemi, passi -> problemi + passi }.distinctUntilChanged())
    }

    // ── I problemi ───────────────────────────────────────────────────────────

    private val riattiva = listOf(Permesso.NOTIFICHE to "Non vedo più le notifiche", Permesso.USO_DELLE_APP to "Non vedo più quali app usi")
        .map { (permesso, frase) -> Triple(permesso, frase, PassoPermesso(servizi, permesso)) }

    private enum class Evita { PROPOSTA, GUIDA, ANCORA, FATTO, NON_SI_SA }
    private val evita = MutableStateFlow(Evita.PROPOSTA)

    private fun problemi(): Flow<List<Proposta>> {
        val tolti = riattiva.map { (permesso, frase, passo) ->
            combine(ritorni, passo.testo("$frase · Riattiva")) { _, testo -> quandoTolto(permesso, passo.dato)?.let { tolto(permesso, it, testo, passo) } }
        }
        val chiusura = servizi.archivio.ascolto().buchiFra(adesso() - UN_GIORNO, Long.MAX_VALUE).map(::ultimaChiusura)
        val fissi = combine(ritorni, evita, chiusura) { _, fase, buco -> listOfNotNull(guarita(), buco?.takeIf { it.da != file.getLong(EVITATA, -1) }?.let { chiuso(it, fase) }) }
        return combine(mandateVia, fissi, combine(tolti) { it.filterNotNull() }) { via, uno, due -> (uno + due).filterNot { it.chiave in via } }
    }

    private fun problema(chiave: String, tipo: String, testo: String, perche: String, scade: Long? = null, alTocco: suspend () -> Unit) =
        Proposta(chiave, tipo, testo, perche, Proposta.Ordine.PRIMO_AVVIO, scade, alTocco = alTocco)

    private fun guarita(): Proposta? = riserva.guarita()?.let { quando ->
        problema("guarita.$quando", "guarita", "${momento(quando, adesso()).replaceFirstChar(Char::uppercase)} mi ero bloccato, ora funziono · Cosa è successo", "Al posto della casa hai visto un elenco di app. Il motivo resta nella pagina di Filo.") {
            riserva.detto()
            servizi.navigazione.apri(CHIUSURA)
        }
    }

    private fun tolto(permesso: Permesso, quando: Long, testo: String, passo: PassoPermesso) =
        problema("tolto.$permesso.$quando", "tolto.$permesso", testo, "Il permesso c'era e adesso non c'è più. Senza, tutto il resto funziona.", alTocco = passo::avanti)

    /** Da quando un permesso che c'era non c'è più. */
    private fun quandoTolto(permesso: Permesso, dato: Boolean): Long? {
        val chiave = "tolto.$permesso"
        if (dato) file.edit { putLong(chiave, 0) }
        else if (file.getLong(chiave, -1) == 0L) file.edit { putLong(chiave, adesso()) }
        return file.getLong(chiave, -1).takeIf { it > 0 }
    }

    private fun chiuso(buco: Buco, fase: Evita): Proposta {
        val proposta = "Il telefono mi ha chiuso ${buco.ore()} · Evita"
        val testo = when (fase) {
            Evita.PROPOSTA -> proposta
            Evita.GUIDA -> attivo.guida?.let { "$it · Apri" } ?: proposta
            Evita.ANCORA -> "Il limite c'è ancora: il telefono può richiudermi · Evita"
            Evita.FATTO -> "Fatto: ora posso restare attivo"
            Evita.NON_SI_SA -> "Da qui non vedo se è bastato: se mi chiude ancora te lo dico"
        }
        return problema("chiuso.${buco.da}", "chiuso", testo, "In quelle ore non ho potuto contare le notifiche. Il telefono chiude le app per risparmiare batteria.", scade = buco.a + UN_GIORNO) { evitaAncora(buco) }
    }

    private suspend fun evitaAncora(buco: Buco) {
        if (evita.value == Evita.FATTO || evita.value == Evita.NON_SI_SA) return
        if (evita.value == Evita.PROPOSTA && attivo.guida != null) { evita.value = Evita.GUIDA; return }
        val siVede = !attivo.senzaLimiti
        Ritorni.dopo(attivo::apri)
        evita.value = if (!siVede) Evita.NON_SI_SA else if (attivo.senzaLimiti) Evita.FATTO else Evita.ANCORA
        if (evita.value == Evita.ANCORA) return
        delay(CONFERMA)
        file.edit { putLong(EVITATA, buco.da) }
        evita.value = Evita.PROPOSTA
        Ritorni.segna()
    }

    // ── I passi del primo avvio ──────────────────────────────────────────────

    private class Vista(val prima: Set<String>, val via: Set<String>, val fatti: List<Boolean>)

    /** Sopravvive a chi guarda: al ritorno dalla pagina di Android la casa può rileggere tutto da capo. */
    private var mostrato: PassoDiAvvio.Quale? = null

    private fun passi(): Flow<List<Proposta>> {
        val voci = servizi.aree.vociDiPagina.filter { it.passo != null }.sortedBy { it.passo!!.quale }
        if (voci.isEmpty()) return flowOf(emptyList())
        val fatti = combine(voci.map { it.passo!!.fatto }) { it.toList() }
        return ritorni.flatMapLatest {
            val prima = mandateVia.first()
            combine(mandateVia, fatti) { via, ora -> Vista(prima, via, ora) }
        }.transformLatest { vista ->
            voci.zip(vista.fatti).forEach { (voce, fatto) -> if (fatto) file.edit { putBoolean("fatto.${voce.passo!!.quale}", true) } }
            val riuscito = voci.zip(vista.fatti).find { (voce, fatto) -> fatto && voce.passo!!.quale == mostrato }?.first
            if (riuscito != null) {
                val conferma = conferma(riuscito)
                if (conferma.chiave !in vista.via) { emit(listOf(conferma)); delay(CONFERMA) }
                mostrato = null
            }
            // Due richieste di fila dopo un no sono insistenza: la prossima aspetta un ritorno.
            val appenaRifiutato = voci.any { it.chiave in vista.via && it.chiave !in vista.prima }
            // Fatto una volta basta: chi poi toglie il permesso, o cambia casa, l'ha voluto.
            val prossimo = voci.find { it.chiave !in vista.via && !file.getBoolean("fatto.${it.passo!!.quale}", false) }.takeUnless { appenaRifiutato }
            mostrato = prossimo?.passo?.quale
            if (prossimo == null) emit(emptyList()) else emitAll(prossimo.passo!!.testo.map { listOf(passo(prossimo, it)) })
        }
    }

    private val VoceDiPagina.chiave get() = "primo_avvio.${passo!!.quale}"

    // Il tipo è diverso per ogni passo: dopo due no dello stesso tipo la riga smette, e qui ogni no vale per un passo solo.
    private fun passo(voce: VoceDiPagina, testo: String) =
        Proposta(voce.chiave, voce.chiave, testo, voce.spiegazione, Proposta.Ordine.PRIMO_AVVIO, alTocco = voce.passo!!.alTocco)

    private fun conferma(voce: VoceDiPagina) =
        Proposta("fatto.${voce.chiave}", "fatto.${voce.chiave}", voce.passo!!.conferma, voce.spiegazione, Proposta.Ordine.PRIMO_AVVIO) {}

    companion object {
        val CONFERMA = 5.seconds
        const val CHIUSURA = "ultima_chiusura"
        private const val EVITATA = "chiusura_evitata"
        private const val UN_GIORNO = 86_400_000L
    }
}
