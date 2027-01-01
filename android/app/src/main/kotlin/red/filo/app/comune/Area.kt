package red.filo.app.comune

import androidx.compose.runtime.Composable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.AppGuidate
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CopiaDeiDati
import red.filo.app.comune.contratti.CorrezioniDelleNotifiche
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Microfono
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.PassoDiAvvio
import red.filo.app.comune.contratti.RegistroDelleNotifiche
import red.filo.app.comune.contratti.Risultati
import red.filo.app.comune.contratti.RiquadroInCasa
import red.filo.app.comune.contratti.Segnalazioni
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.Trovatore
import red.filo.app.comune.contratti.VoceDiMenu

/**
 * Un pezzo dell'app, in una cartella sua sotto `aree/`. Dice cosa porta riempiendo questo oggetto: le altre aree e le
 * parti comuni non la nominano mai. Regole: patterns/android-aree-e-contratti.md.
 */
interface Area {
    /** Quello della sua cartella. */
    val nome: String

    val impostazioni: List<Impostazione<*>> get() = emptyList()

    fun fonti(servizi: Servizi): List<FonteDiRicerca> = emptyList()
    fun azioni(servizi: Servizi): List<Azione> = emptyList()
    fun proposte(servizi: Servizi): List<FonteDiProposte> = emptyList()
    fun vociDiPagina(servizi: Servizi): List<VoceDiPagina> = emptyList()
    fun schermate(servizi: Servizi): List<Schermata> = emptyList()

    /** Il modello che risponde: lo porta un'area sola. */
    fun modello(servizi: Servizi): Modello? = null

    /** Le righe sopra la barra mentre si scrive: le porta un'area sola. */
    fun risultati(servizi: Servizi): Risultati? = null

    /** Chi cerca fra le cose troppo numerose per la tabella: lo porta un'area sola. */
    fun trovatore(servizi: Servizi): Trovatore? = null

    /** Dove va una frase mandata a Filo: lo porta un'area sola. */
    fun domande(servizi: Servizi): Domande? = null

    /** Chi tiene e prepara le cose allegate: lo porta un'area sola. */
    fun argomenti(servizi: Servizi): Argomenti? = null

    /** Le correzioni sulle notifiche che possono uscire dal telefono: le porta un'area sola, quella che le filtra. */
    fun correzioni(servizi: Servizi): CorrezioniDelleNotifiche? = null

    /** Chi ascolta dalla barra: lo porta un'area sola. */
    fun microfono(servizi: Servizi): Microfono? = null

    /** Il posto con cui chiede chi non ha una chiave sua: lo porta un'area sola. */
    fun accesso(servizi: Servizi): Accesso? = null

    /** Chi legge e conserva le notifiche, e chi decide se devono suonare: ognuno lo porta un'area sola. */
    fun registroNotifiche(servizi: Servizi): RegistroDelleNotifiche? = null
    fun filtro(servizi: Servizi): FiltroDelleNotifiche? = null

    /** Le pagine web in cui Filo può agire da sé: le porta un'area sola, quella che le mostra. */
    fun pagineGuidate(servizi: Servizi): PagineGuidate? = null

    /** Le altre app in cui Filo può agire da sé: le porta un'area sola, quella che le guarda e le tocca. */
    fun appGuidate(servizi: Servizi): AppGuidate? = null

    /** Cosa sta sotto i messaggi del filo scritti da quest'area, per id: un lavoro ancora in corso, e cosa ci si può fare. */
    fun sotto(servizi: Servizi): Flow<Map<Long, SottoIlMessaggio>>? = null

    /** A chi si segnala una risposta: lo porta un'area sola. */
    fun segnalazioni(servizi: Servizi): Segnalazioni? = null

    /** La copia dei dati in un file: la porta un'area sola. */
    fun copiaDeiDati(servizi: Servizi): CopiaDeiDati? = null

    /** Il riquadro vicino alla riga della casa: lo porta un'area sola. */
    fun riquadro(servizi: Servizi): RiquadroInCasa? = null

    /** Una frase scritta dall'utente che si capisce senza rete e senza modello. Nel dubbio nullo: ci pensa il modello. */
    suspend fun capisci(servizi: Servizi, frase: String): Intesa? = null

    /**
     * Il testo di una cosa di quest'area messa fra gli allegati: si legge solo quando la si allega, e non quando se ne mostra il
     * menu. [indirizzo]: quello dell'allegato, con uno schema suo. Nullo: non è di quest'area.
     */
    suspend fun testoDi(servizi: Servizi, indirizzo: String): String? = null

    /** Un indirizzo del web toccato in qualunque parte di Filo. Falso: lo apre il browser del telefono. */
    fun apriIlLink(servizi: Servizi, indirizzo: String): Boolean = false

    /** Una volta, quando l'app parte e prima che si veda la casa: qui si lancia lavoro in [Servizi.ambito], non si aspetta. */
    fun avvia(servizi: Servizi) {}
}

/**
 * Una pagina intera. [nome] unico in tutta l'app: è con quello che un'altra area la apre. Sta da sé fra le barre di Android
 * e sopra la tastiera; [finoAiBordi]: ci disegna sotto, per una foto o una pagina web, e fa posto lei a ciò che si tocca.
 * [sfondoDelTelefono]: dietro si vede quello scelto dall'utente per il telefono, e non il colore di Filo.
 *
 * Il filo (`Navigazione.FILO`) lo disegna la casa, che gli fa seguire il dito: sta sopra la barra, e la barra non la mette lui.
 */
class Schermata(
    val nome: String,
    val finoAiBordi: Boolean = false,
    val sfondoDelTelefono: Boolean = false,
    val contenuto: @Composable (argomento: String?) -> Unit,
)

/** Una riga della pagina di Filo. [valore]: ciò che si legge a destra, «Acceso» o «4,20 $ su 20 $». */
class VoceDiPagina(
    val posto: Posto,
    val testo: String,
    /** Quella della pressione lunga. */
    val spiegazione: String,
    val valore: Flow<String?> = flowOf(null),
    /** Una frase da leggere prima di toccare, come cosa esce dal telefono: sta sotto il nome, per intero. */
    val sotto: Flow<String?>? = null,
    /** Nullo: c'è sempre. Falso finché quella riga non può fare niente. */
    val siVede: Flow<Boolean>? = null,
    /** Ciò che di quella cambia, come l'ora dell'ultimo controllo: si legge dopo la spiegazione. */
    val stato: () -> String? = { null },
    /** Cosa toccare nella pagina di Android che il tocco apre: si legge prima di uscire da Filo. Nullo: il tocco fa e basta. */
    val prima: () -> String? = { null },
    /** Le altre voci della pressione lunga, sotto la spiegazione. */
    val menu: () -> List<VoceDiMenu> = { emptyList() },
    /** Se la riga la propone anche al primo avvio: mandata via da lì, si ritrova qui. */
    val passo: PassoDiAvvio? = null,
    val alTocco: suspend () -> Unit,
) {
    /** L'ordine della pagina (punto 6.11 della pagina di disegno). */
    enum class Posto { CASA, ASSISTENTE, MODELLO, COSA_VEDE_FILO, COPIA_DEI_DATI, CANCELLA_TUTTO, AGGIORNAMENTI, ASPETTO }
}
