package red.filo.app.aree.chiedi

import java.util.Locale
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.UsoDelModello
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.ModelloDelPosto
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Regia
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.restaPoco

/** Tutto ciò che serve a una domanda, una volta sola per l'app. */
internal class DomandeAFilo(val servizi: Servizi, val attrezzi: Attrezzi) : Domande {
    val chiave = Chiave(servizi.impostazioni, attrezzi.cifra, attrezzi.anthropic)
    val cassa = Cassa(servizi.archivio.spesa(), servizi.impostazioni, attrezzi.adesso)
    val contesto = Contesto(servizi, attrezzi.adesso)
    /** Il posto, per chi non ha una chiave sua. */
    val accesso get() = servizi.aree.accesso
    val chiamata = Chiamata(attrezzi.anthropic, attrezzi.openRouter, chiave, cassa, servizi.impostazioni) { accesso }
    val tempi = Tempi(servizi.impostazioni)
    val modello = ModelloAnthropic(chiamata, servizi)
    val motore = Motore(this)
    val proposte: FonteDiProposte = Proposte(this)

    fun perIlModello(azioni: List<Azione>): List<JSONObject> = strumenti(azioni).onEach { azione ->
        azione.getJSONObject("input_schema").getJSONObject("properties")
            .put(RESTA, JSONObject().put("type", "string").put("description", "Cosa ti resta da dire o da fare dopo questa azione. Vuoto se niente."))
    }

    fun inDisparte(cosa: suspend () -> Unit) { servizi.ambito.launch { cosa() } }

    /** A chi è uscito da Filo. [evento]: dove si apre il filo. */
    fun avvisa(evento: Long, frase: String) {
        if (attrezzi.davanti.value || frase.isBlank()) return
        servizi.impostazioni.scrivi(ARRIVATA_FUORI, true)
        attrezzi.avvisi.risposta(evento, frase)
    }

    // ---- La chiave

    fun chiaveBuona() = chiave.leggi() != null && !servizi.impostazioni.leggi(CHIAVE_RIFIUTATA)

    /** Prende quella fra le cose copiate, se non gliene si dà una, e dice com'è andata. */
    suspend fun incollaChiave(testo: String? = null): Chiave.Esito {
        val esito = chiave.metti(testo ?: attrezzi.telefono.copiato().orEmpty())
        if (esito == Chiave.Esito.ASPETTA_LA_RETE) attrezzi.sveglia()
        return esito.also { racconta(it) }
    }

    suspend fun provaLaChiaveCheAspetta() { chiave.provaQuellaCheAspetta()?.takeIf { it != Chiave.Esito.ASPETTA_LA_RETE }?.let { racconta(it) } }

    private suspend fun racconta(esito: Chiave.Esito) = attrezzi.telefono.dici(
        when (esito) {
            Chiave.Esito.BUONA -> "La chiave va bene"
            Chiave.Esito.NON_BUONA -> if (chiaveBuona()) "Questa chiave non va. Resta quella di prima" else "Questa chiave non va: controlla di averla copiata intera"
            Chiave.Esito.ASPETTA_LA_RETE -> "La provo appena c'è rete"
            Chiave.Esito.NON_E_UNA_CHIAVE -> "Copia prima la chiave, poi tocca di nuovo qui"
        },
    )

    // ---- La chiave o il posto

    /** Risponde la chiave dell'utente. Senza un'area che porta il posto è l'unica strada. */
    val rispondeLaChiave get() = chiave.tua || accesso == null

    private fun posto(): Flow<StatoDelPosto?> = accesso?.stato ?: flowOf(null)

    val puoRispondere: Flow<Boolean> get() = combine(chiave.stato, posto()) { c, posto -> if (c.tua) !c.daProvare && !c.rifiutata else posto is StatoDelPosto.Dentro }

    override val chiaveTua: Flow<Boolean> get() = chiave.stato.map { it.tua }.distinctUntilChanged()

    override fun senzaChiave() = chiave.mettiDaParte(true)

    override val senzaRisposta: Flow<List<Long>> get() = combine(motore.aperte, motore.vive) { aperte, vive ->
        aperte.filter { it.dati.fermo in SENZA_POSTO && it.riga.id !in vive }.sortedBy { it.riga.scritta }.map { it.dati.risposta ?: it.domanda.id }
    }.distinctUntilChanged()

    /** Il modello scelto per tutte le domande: un nome di [ModelloClaude] con la chiave, quello di OpenRouter col posto. */
    fun scelto(): String = if (rispondeLaChiave) servizi.impostazioni.leggi(MODELLO).name else accesso!!.regia.value.scelto(servizi.impostazioni.leggi(MODELLO_DEL_POSTO)).id

    // ---- Per chi disegna

    override suspend fun manda(contenuto: Bozza.Contenuto) = motore.manda(contenuto, scelto())

    /** Cresce quando l'utente risponde ad Android per gli avvisi: è un permesso, e non avvisa da sé quando cambia. */
    private val chiestiGliAvvisi = MutableStateFlow(0)

    fun chiediGliAvvisi() = inDisparte {
        servizi.permessi.chiedi(Permesso.AVVISI)
        chiestiGliAvvisi.update { it + 1 }
    }

    override val stati: Flow<Map<Long, SottoIlMessaggio>> = combine(motore.aperte, motore.vive, chiave.stato, posto(), chiestiGliAvvisi) { aperte, vive, chiave, posto, _ ->
        aperte.mapNotNull { a ->
            val dove = a.dati.risposta ?: a.domanda.id
            val sotto = if (a.riga.id in vive) {
                SottoIlMessaggio(vive[a.riga.id], voci = listOf(VoceDiMenu("Ferma") { motore.ferma(a.riga.id) }))
            } else {
                sotto(a, this, chiave, posto)
            }
            sotto?.let { dove to it }
        }.toMap()
    }

    override val inCorso: Flow<Set<Long>> = motore.vive.map { it.keys }

    @OptIn(ExperimentalCoroutinesApi::class)
    override val menu: Flow<Menu> = chiave.stato.map { it.tua || accesso == null }.distinctUntilChanged().flatMapLatest { sua -> if (sua) menuDiChiPaga() else menuDelPosto(accesso!!) }

    /** Col posto non si paga, e i dollari non dicono niente: si dice quanto pesa sulla settimana. */
    private fun menuDelPosto(accesso: Accesso) = combine(accesso.stato, accesso.regia, servizi.impostazioni.flusso(TEMPI)) { stato, regia, _ ->
        val leggera = (stato as? StatoDelPosto.Dentro)?.takeIf { it.leggera }
        Menu(
            CHIEDI_A_FILO,
            spiegazione = leggera?.let { restaPoco(it.riparte, attrezzi.adesso()) },
            voci = (if (leggera != null) listOf(regia.leggero) else regia.modelli).map { m ->
                VoceDiMenu(voceDelModello(m.nome, ModelloClaude.di(m.id)?.adatto, m.consumo, tempi.scritto(m.id))) { motore.manda(servizi.bozza.prendi(), m.id) }
            },
        )
    }

    private fun menuDiChiPaga() = combine(servizi.bozza.contenuto, contesto.eventi(), cassa.speso(), cassa.ultimiGiorni(), servizi.impostazioni.flusso(TEMPI)) { bozza, eventi, speso, usati, _ ->
        val prima = contesto.pesoPrima(eventi)
        val adesso = contesto.peso(bozza.testo, bozza.allegati)
        Menu(
            CHIEDI_A_FILO,
            spiegazione = "Speso ${speso.suTetto} questo mese",
            voci = ModelloClaude.entries.map { m ->
                val costo = m.costo(uso(m, prima, adesso, usati))
                VoceDiMenu(voceDelModello(m.nome, m.adatto, circa(costo), tempi.scritto(m.name))) { motore.manda(servizi.bozza.prendi(), m.name) }
            },
        )
    }

    /** Cosa farebbe pagare questa domanda: ciò che Anthropic ha letto da poco lo ricorda, e costa molto meno. */
    private fun uso(modello: ModelloClaude, prima: Long, adesso: Long, usati: List<UsoDelModello>): Uso {
        val suo = usati.find { it.modello == modello.id }
        val uscita = usati.takeIf { it.isNotEmpty() }?.let { tutti -> tutti.sumOf { it.uscita } / tutti.sumOf { it.quante } }?.coerceAtLeast(1) ?: USCITA_TIPICA
        val ricorda = suo != null && attrezzi.adesso() - suo.ultima < CINQUE_MINUTI
        return if (ricorda) Uso(letti = prima, scritti = adesso, uscita = uscita) else Uso(scritti = prima + adesso, uscita = uscita)
    }

    private companion object {
        /** Una risposta di due frasi con ciò che il modello pensa prima, finché non c'è una misura. */
        const val USCITA_TIPICA = 400L
        const val CINQUE_MINUTI = 5 * 60_000L
    }
}

/** Col carattere grande va a capo fra una parte e l'altra: né un punto né un trattino restano soli in cima a una riga. */
internal fun voceDelModello(nome: String, adatto: String?, costo: String, tempo: String) =
    listOfNotNull(nome, adatto, costo, tempo).joinToString("\u00A0· ") { it.replace("— ", "—\u00A0") }

internal val ModelloDelPosto.consumo get() = if (consumaPoco) "consuma poco" else "consuma di più"

/** L'owner può togliere un modello dal suo elenco dopo che l'utente l'ha scelto. */
internal fun Regia.scelto(id: String): ModelloDelPosto = modelli.scelto(id) ?: predefinito

/** Quanto ci mettono le prime parole di ogni modello su questo telefono. */
internal class Tempi(private val impostazioni: Impostazioni) {
    private fun tutti(): Map<String, Long> =
        impostazioni.leggi(TEMPI).split(';').mapNotNull { t -> t.split('=').takeIf { it.size == 2 }?.let { (nome, ms) -> ms.toLongOrNull()?.let { nome to it } } }.toMap()

    /** Pesa di più ciò che è già stato misurato: una rete lenta una volta non dice com'è il modello. */
    @Synchronized
    fun misurato(modello: String, ms: Long) {
        val tutti = tutti()
        val nuovo = tutti[modello]?.let { (it * 3 + ms) / 4 } ?: ms
        impostazioni.scrivi(TEMPI, (tutti + (modello to nuovo)).entries.joinToString(";") { "${it.key}=${it.value}" })
    }

    fun scritto(modello: String): String {
        val ms = tutti()[modello] ?: return "— ${ModelloClaude.di(modello)?.velocita.orEmpty()}".trim()
        return if (ms < 950) String.format(Locale.ITALY, "%.1f s", ms.coerceAtLeast(100) / 1000.0) else "${(ms + 500) / 1000} s"
    }
}
