package red.filo.app.finti

import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.Componente
import red.filo.app.comune.Componenti
import red.filo.app.comune.componente
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.Dichiarazione
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.contratti.Leggera
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Microfono
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.ModelloDelPosto
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.PezzoDiDomanda
import red.filo.app.comune.contratti.Preparata
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Regia
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.Token
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.nomeBreve

// Una versione finta per ogni contratto, per le prove di tutte le aree. Stanno in `debug`: le vedono le prove sul computer,
// quelle sul telefono e le immagini, e l'app che si installa non le ha.

/** Dà [pezzi] uno alla volta, ogni [ogni] millisecondi. [richieste]: cosa gli è stato chiesto. */
class ModelloFinto(var pezzi: List<Pezzo>, private val ogni: Long = 0, override var limiti: LimitiDelModello = LimitiDelModello()) : Modello {
    // Chi prepara più risposte insieme le chiede da fili di lavoro diversi.
    val richieste = CopyOnWriteArrayList<Richiesta>()

    override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
        richieste += richiesta
        pezzi.forEach { delay(ogni); emit(it) }
    }

    companion object {
        val CONSUMO = Consumo("finto", ingresso = 100, uscita = 20, microdollari = 1_000)

        fun cheRisponde(testo: String, ogni: Long = 0) =
            ModelloFinto(testo.split(Regex("(?<= )")).map(Pezzo::Testo) + Pezzo.Fine(CONSUMO), ogni)

        /** Si interrompe dopo [prima]. */
        fun cheNonPuo(causa: ErroreModello, prima: String = "") =
            ModelloFinto(listOfNotNull(prima.takeIf { it.isNotEmpty() }?.let(Pezzo::Testo), Pezzo.Errore(causa)))
    }
}

/**
 * [risposta]: cosa farà l'utente quando glielo si chiede. [chiesti]: cosa gli è stato chiesto davvero. Il componente legato
 * al permesso si accende col sì e si spegne col no, come con quelli veri.
 */
class PermessiFinti(
    dati: Set<Permesso> = emptySet(),
    var risposta: StatoPermesso = StatoPermesso.DATO,
    private val componenti: Componenti = ComponentiFinti(),
) : Permessi {
    val stati = dati.associateWith { StatoPermesso.DATO }.toMutableMap()
    val chiesti = mutableListOf<Permesso>()

    /** Falso: a ciò che Filo dichiara si risponde «Non ora». */
    var diceAccetto = true

    override suspend fun accetta(dichiarazione: Dichiarazione) = diceAccetto

    init {
        dati.mapNotNull { it.componente }.forEach(componenti::accendi)
    }

    override fun stato(permesso: Permesso) = stati[permesso] ?: StatoPermesso.MAI_CHIESTO

    override suspend fun chiedi(permesso: Permesso): StatoPermesso {
        if (stato(permesso) != StatoPermesso.DATO) {
            chiesti += permesso
            stati[permesso] = risposta
        }
        permesso.componente?.let { if (stato(permesso) == StatoPermesso.DATO) componenti.accendi(it) else componenti.spegni(it) }
        return stato(permesso)
    }
}

class ImpostazioniFinte : Impostazioni {
    private val scritte = MutableStateFlow(emptyMap<String, String>())

    override fun <T : Any> leggi(impostazione: Impostazione<T>): T = impostazione.daTesto(scritte.value[impostazione.chiave])
    override fun <T : Any> flusso(impostazione: Impostazione<T>): Flow<T> =
        scritte.map { impostazione.daTesto(it[impostazione.chiave]) }.distinctUntilChanged()

    override fun <T : Any> scrivi(impostazione: Impostazione<T>, valore: T): T =
        impostazione.ammesso(valore).also { rimasto -> scritte.update { it + (impostazione.chiave to impostazione.inTesto(rimasto)) } }

    override fun azzera(impostazione: Impostazione<*>) = scritte.update { it - impostazione.chiave }

    override fun scritta(impostazione: Impostazione<*>) = impostazione.chiave in scritte.value
}

class ComponentiFinti : Componenti {
    val accesi = mutableSetOf<Componente>()
    override fun acceso(componente: Componente) = componente in accesi
    override fun accendi(componente: Componente) { accesi += componente }
    override fun spegni(componente: Componente) { accesi -= componente }
}

/** Dà ogni argomento per nome, senza leggere niente. [fatti]: cosa gli è stato chiesto. */
class ArgomentiFinti : Argomenti {
    val fatti = mutableListOf<Pair<String, Allegato>>()

    override fun apri(allegato: Allegato) { fatti += "apri" to allegato }
    override fun riprova(allegato: Allegato) { fatti += "riprova" to allegato }
    override fun voci(allegato: Allegato) = listOf(VoceDiMenu("Togli dal filo") { fatti += "togli" to allegato })
    override fun rimetti(allegato: Allegato) { fatti += "rimetti" to allegato }
    override suspend fun peso(allegato: Allegato) = Token()
    override suspend fun perIlModello(domande: List<Messaggio.DellUtente>) = domande.map { domanda ->
        Preparata(domanda.allegati.map { PezzoDiDomanda.Testo(it.nomeBreve) } + PezzoDiDomanda.Testo(domanda.testo))
    }
}

/** Accende e spegne una luce che non c'è. */
class AzioneFinta(override val nome: String = "accendi_luce", var siDisfa: Boolean = true, override val costo: Costo = Costo.SI_DISFA) : Azione {
    var accesa = false
        private set
    override val descrizione = "Accende la luce di una stanza"
    override val parametri = listOf(Parametro("stanza", "Quale stanza"))
    override val senzaRete = true

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val stanza = argomenti.optString("stanza").ifBlank { return EsitoAzione.NonRiuscita("Non so in quale stanza") }
        accesa = true
        return EsitoAzione.Fatta("Luce accesa in $stanza", ricevuta = stanza)
    }

    override suspend fun annulla(ricevuta: String): Boolean = siDisfa.also { if (it) accesa = false }
}

/** La dà un'area di prova, da `domande`. Il menu e gli stati si cambiano dal loro `value`. */
class DomandeFinte : Domande {
    val mandate = CopyOnWriteArrayList<Bozza.Contenuto>()
    override val menu = MutableStateFlow<Menu?>(null)
    override val stati = MutableStateFlow(emptyMap<Long, SottoIlMessaggio>())
    override val inCorso = MutableStateFlow(emptySet<Long>())
    override val chiaveTua = MutableStateFlow(false)
    override val senzaRisposta = MutableStateFlow(emptyList<Long>())
    override fun senzaChiave() { chiaveTua.value = false }

    /** Come si risponde a chi manda: l'id del messaggio nato nel filo. */
    var nasce: suspend (Bozza.Contenuto, Long?) -> Long? = { _, _ -> null }

    override suspend fun manda(contenuto: Bozza.Contenuto, quando: Long?): Long? {
        mandate += contenuto
        return nasce(contenuto, quando)
    }
}

/** Sta come gli dici: [stato], [livello] e [menu] si cambiano dal loro `value`. [fatti]: i tocchi che ha ricevuto. */
class MicrofonoFinto(iniziale: Ascolto = Ascolto.Riposo, forte: Float = 0f) : Microfono {
    override val stato = MutableStateFlow(iniziale)
    override val livello = MutableStateFlow(forte)
    override val menu = MutableStateFlow<Menu?>(null)
    override val sotto = MutableStateFlow(emptyMap<Long, SottoIlMessaggio>())
    val fatti = mutableListOf<String>()

    override fun tocca() { fatti += "tocca" }
    override fun trattieni() { fatti += "trattieni" }
    override fun continua(dove: Int) { fatti += "continua $dove" }
}

/** Un posto che è come gli si dice, da `stato.value`. [visti]: chi ha risposto, com'è stato riferito. */
class AccessoFinto(iniziale: StatoDelPosto = StatoDelPosto.InArrivo, var chiave: String? = null, regia: Regia = REGIA) : Accesso {
    override val stato = MutableStateFlow(iniziale)
    override val regia = MutableStateFlow(regia)
    val visti = CopyOnWriteArrayList<String?>()
    @Volatile var consumi = 0

    /** Cosa succede quando la chiave viene rifiutata: quella nuova, se ce n'è una. */
    var nuova: String? = null

    override suspend fun pronto() = stato.value
    override fun chiave() = chiave
    override suspend fun rifiutata(chiave: String): Boolean = nuova?.also { this.chiave = it } != null
    /** Cosa dice il conto quando il servizio rifiuta una domanda per ciò che resta. */
    var eFinita = true
    override suspend fun finita(): Boolean = eFinita.also { if (it) stato.value = StatoDelPosto.Finito(FRA_POCO) }
    override fun consumato() { consumi++ }
    override fun haServito(chi: String?, modello: String): Boolean {
        visti += chi
        return chi == null || chi == "Anthropic"
    }

    /** Il server, finto: senza, non ci si arriva. */
    var server: (funzione: String, dati: JSONObject) -> JSONObject? = { _, _ -> null }
    override suspend fun chiedi(funzione: String, dati: JSONObject) = server(funzione, dati)

    companion object {
        /** Lunedì 21 dicembre 2026, a mezzogiorno. */
        const val FRA_POCO = 1_797_854_400_000L
        val GRANDE = ModelloDelPosto("anthropic/claude-opus-5.6", "high")
        val PICCOLO = ModelloDelPosto("anthropic/claude-haiku-5.5")
        val REGIA = Regia(listOf(GRANDE, PICCOLO), GRANDE, Leggera(PICCOLO.id), listOf("Escluso Inventato"))
    }
}

/** Le proposte che le dai: si cambiano da `proposte.value`. */
class FonteDiProposteFinta(iniziali: List<Proposta> = emptyList()) : FonteDiProposte {
    override val proposte = MutableStateFlow(iniziali)
}

fun propostaFinta(testo: String, ordine: Proposta.Ordine = Proposta.Ordine.SCADE, scade: Long? = null, alTocco: suspend () -> Unit = {}) =
    Proposta(chiave = testo, tipo = "finta", testo = testo, perche = "È una prova", ordine = ordine, scade = scade, alTocco = alTocco)
