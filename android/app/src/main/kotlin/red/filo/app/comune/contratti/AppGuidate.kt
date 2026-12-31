package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.StateFlow

/**
 * Le altre app in cui Filo può guardare e toccare: le porta un'area sola, e dove quell'area non c'è non si usano. Cosa si può
 * toccare, e cosa chiede un sì, lo decide lei guardando la schermata: chi guida può solo chiedere.
 */
interface AppGuidate {
    /** Come si chiama l'interruttore, dovunque lo si nomini. */
    val titolo: String

    /** Il permesso di Android e il sì dell'utente, insieme. */
    val accese: StateFlow<Boolean>

    /** La pagina da cui si accendono e si spengono, e in cui si sceglie quali. */
    fun apriLaPagina()

    fun nome(pacchetto: String): String

    /** Perché quella app non si può usare, detto a chi legge. Nullo: si può, o la prima volta lo chiede. */
    fun perNo(pacchetto: String): String?

    /**
     * Uno alla volta. [nominata]: se l'app con quel pacchetto l'ha nominata l'utente; per ogni altra si chiede, e il sì vale per
     * questo compito. [mostra]: il tocco sulla striscia, da fermo. → ciò che dà [guida], o nullo se è stato chiuso o non è potuto partire.
     */
    suspend fun <T : Any> guida(nome: String, nominata: (String) -> Boolean, mostra: () -> Unit, guida: suspend AppInMano.() -> T): T?
}

/** Com'è finita una richiesta. Chi guida il compito deve distinguerle, o riproverebbe a caso. */
enum class EsitoDelGesto {
    FATTO,

    /** L'elemento c'è ancora ma non è più lui: ha un altro nome o un altro stato. */
    CAMBIATO,
    NON_TROVATO,
    APP_VIETATA,
    SOLO_GUARDARE,

    /** Android segna la schermata come protetta: non è vuota, è chiusa. */
    PROTETTA,
    NON_SI_LEGGE,

    /** Un campo o un pulsante che Filo non tocca, nemmeno con un sì. */
    NON_SI_PUO,
    RIFIUTATO,
    NON_RIUSCITO,

    /** L'utente ci ha messo le mani: niente è partito, e ciò che si era deciso va deciso di nuovo. */
    INTERROTTO,

    /** Il compito è finito o è stato fermato: non parte altro. */
    FERMATO,
}

data class RispostaDelGesto(val esito: EsitoDelGesto, val perche: String? = null, val schermo: SchermoLetto? = null, val foto: Foto? = null)

/** Un compito in corso: è l'unica strada per leggere e toccare un'altra app. */
interface AppInMano {
    /** Rilegge la schermata davanti. */
    suspend fun leggi(): RispostaDelGesto
    suspend fun tocca(elemento: ElementoLetto, sul: SulGesto = SulGesto()): RispostaDelGesto
    suspend fun toccaALungo(elemento: ElementoLetto, sul: SulGesto = SulGesto()): RispostaDelGesto
    suspend fun scrivi(elemento: ElementoLetto, testo: String, sul: SulGesto = SulGesto()): RispostaDelGesto

    /** Più campi, e poi il tasto, con un sì solo che li dice tutti. Prima dell'ultimo tocco si rilegge: se è cambiato altro, si richiede. */
    suspend fun compila(campi: List<Pair<ElementoLetto, String>>, poi: ElementoLetto?, sul: SulGesto = SulGesto()): RispostaDelGesto
    suspend fun scorri(elenco: ElementoLetto, avanti: Boolean = true): RispostaDelGesto
    suspend fun indietro(): RispostaDelGesto
    suspend fun apri(pacchetto: String): RispostaDelGesto

    /**
     * Un'immagine di quell'elemento, o della figura senza parole più grande che c'è, con le zone delicate già coperte. La schermata
     * intera mai: Android non dice a Filo quali parti l'app tiene riservate, e lì si vedrebbero.
     */
    suspend fun fotografa(elemento: ElementoLetto? = null): RispostaDelGesto

    /** Il passo di adesso, nella striscia. */
    fun dice(passo: String)

    /** Perché è fermo, o nullo se lavora: si ferma anche al primo tocco dell'utente sullo schermo. */
    val fermo: StateFlow<String?>

    /** Da qui non legge e non tocca niente, finché [riprendi]. */
    fun pausa(perche: String)

    /** Torna all'app in cui era. */
    fun riprendi()

    /** Lascia lo schermo all'utente, che deve rispondere altrove: i suoi tocchi non fermano niente. Finisce con [riprendi]. */
    fun attende()

    /** Ciò che è successo davvero. */
    val passi: List<PassoInApp>
}

/** Ciò che chi guida sa di un gesto e la schermata non dice. Può solo farlo pesare di più. */
data class SulGesto(
    /** Avvia, salva, manda: anche se il nome del pulsante non lo dice. */
    val pesa: Boolean = false,

    /** Se dopo si può annullare. Nullo: non si sa, e per chi legge vale come un no. */
    val siAnnulla: Boolean? = null,

    /** I valori letti altrove. */
    val presi: List<PresoDa> = emptyList(),
)

/** [frase]: quella da cui viene, alla lettera. */
data class PresoDa(val valore: String, val da: String, val frase: String? = null)

enum class TipoDiPasso { APRE, TOCCA, SCRIVE, ALTRO }

/**
 * Un passo, com'è andato davvero. [cosa]: la riga da leggere, che dice già se non è stato fatto. [parole]: solo il gesto.
 * [pesante]: ha avuto un sì, e può non tornare indietro.
 */
data class PassoInApp(
    val quando: Long, val app: String, val cosa: String, val esito: EsitoDelGesto, val nota: String? = null, val pesante: Boolean = false,
    val tipo: TipoDiPasso = TipoDiPasso.ALTRO, val parole: String = cosa,
)

enum class RuoloLetto { TESTO, TITOLO, PULSANTE, VOCE, CAMPO, SPUNTA, ELENCO }

/** Ciò che non si legge e non si scrive, in nessuna app. */
enum class Segreto(private val nome: String, private val va: String, private val lo: String) {
    PASSWORD("la password", "va", "la"), CODICE("il codice", "va", "lo"), CARTA("i dati della carta", "vanno", "li"), IBAN("l'IBAN", "va", "lo");

    val scriviTu get() = "Qui $va $nome: $lo scrivi tu"
    val nonLeggo get() = "Ci $va $nome: non $lo leggo"
}

/** Un elemento come lo vede chi guida il compito. [numero] vale per questa lettura; [coperto]: c'era un codice, una carta, un IBAN. */
data class ElementoLetto(
    val numero: Int,
    val ruolo: RuoloLetto,
    val nome: String?,
    val valore: String? = null,
    val coperto: Boolean = false,
    /** Le spunte: accesa o spenta. */
    val acceso: Boolean? = null,
    /** Falso se è grigio. */
    val attivo: Boolean = true,
    /** Non si legge e non si scrive. */
    val segreto: Segreto? = null,
    /** Il numero dell'elenco che lo contiene. */
    val elenco: Int? = null,
)

/** La schermata letta. [tagliato]: era troppo grande per leggerla tutta. */
data class SchermoLetto(val app: String, val titolo: String?, val elementi: List<ElementoLetto>, val tagliato: Boolean = false) {
    /** I pulsanti che chi ha fatto l'app non ha chiamato in nessun modo. */
    val senzaNome get() = elementi.count { it.nome == null && it.ruolo != RuoloLetto.ELENCO }
}
