package red.filo.app.comune.contratti

import android.service.notification.StatusBarNotification
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.flow.Flow
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.componenti.TestoToccato

// Le notifiche passano fra due aree: una le legge e le conserva, l'altra decide se devono suonare. Nessuna delle due nomina l'altra.

/** La tendina del telefono, per quanto la può toccare chi legge le notifiche. */
interface Tendina {
    /** [chiave]: quella di Android. */
    fun togli(chiave: String)
    fun adesso(): List<StatusBarNotification>
}

/**
 * Una notifica appena arrivata. [righe]: ciò che se ne può leggere, già coperto; in una chat una per messaggio ricevuto, e
 * l'ultima è la più recente. [disturba]: l'app la manda con suono o vibrazione, e l'utente non gliel'ha tolto. [riservata]: per
 * quell'app l'utente non vuole che a telefono bloccato si legga. Non sta nella notifica: chi la rimanda la deve nascondere da sé.
 */
class Arrivo(val sbn: StatusBarNotification, val righe: List<RigaNotifica>, val disturba: Boolean, val riservata: Boolean, val tendina: Tendina)

/** Chi decide se una notifica deve suonare: lo porta un'area sola. Senza, e quando non può lavorare, il telefono fa da sé. */
interface FiltroDelleNotifiche {
    /** Falso se di quell'app non c'è niente da togliere: allora non si prepara nemmeno l'[Arrivo]. */
    fun riguarda(pacchetto: String): Boolean

    /** Appena arriva, sul filo principale: ogni istante è suono che si sente. → vero se l'ha tolta, e al suo posto ce n'è una di Filo. */
    fun subito(arrivo: Arrivo): Boolean

    /** Dopo che è scritta. [nuove]: le righe nate da questo arrivo, nessuna per un aggiornamento, nullo se non si è potuta scrivere. [tolta]: cosa ha risposto [subito]. */
    fun registrata(arrivo: Arrivo, nuove: List<RigaNotifica>?, tolta: Boolean)

    /** Se quella notifica ([impronta]) è sparita per mano del filtro: allora non è finita. */
    fun haTolto(impronta: String): Boolean

    /** Una notifica di Filo è sparita. → l'impronta di quella di cui aveva preso il posto, se l'ha tolta o aperta l'utente. */
    fun sparita(sbn: StatusBarNotification, motivo: Int): String?

    /** Le impronte di quelle che nella tendina ci sono ancora, al posto delle originali. */
    fun nellaTendina(): Set<String>

    /** L'utente ha detto se doveva suonare: [riga] è com'è adesso. → la riga del filo che dice cosa ne ha capito, se cambia qualcosa. */
    suspend fun giudicata(riga: RigaNotifica): Evento?

    /** Le voci in più nel menu di una notifica. [detto]: la riga del filo che dice cosa Filo ha capito, con «Annulla». */
    fun voci(riga: RigaNotifica, detto: (Evento) -> Unit): List<VoceDiMenu>

    /** Falso se l'utente ha detto di non mandarne fuori il testo: allora non si porta nemmeno sulla barra. */
    fun siPuoChiedere(riga: RigaNotifica): Boolean

    /** Se il filtro è acceso. */
    val lavora: Flow<Boolean>

    /** Rumore già noto prima di quel momento: Filo o l'utente avevano già tolto il suono a chi l'ha mandata. */
    fun giaNota(riga: RigaNotifica, prima: Long): Boolean
}

/** L'esito come si legge accanto a una notifica. */
val Esito.parola get() = when (this) { Esito.SUONA -> "suonata"; Esito.SENZA_SUONO -> "senza suono"; Esito.DA_PARTE -> "da parte" }

/** Cosa ha deciso chi filtra. [perche]: per chi ha perso qualcosa. [frase]: com'è in breve, per la pagina di ciò che aspetta. */
data class Decisione(val esito: Esito, val perche: String? = null, val aspetta: Boolean? = null, val frase: String? = null)

/** Dove porta il tocco su una notifica: il suo messaggio, la sua app, o da nessuna parte se l'app non c'è più. */
enum class Porta { CHAT, APP, NIENTE }

/** [siRisponde]: la notifica ha ancora la sua risposta. */
data class Strada(val porta: Porta, val siRisponde: Boolean)

sealed interface EsitoRisposta {
    /** La notifica non c'è più, o adesso è di un'altra chat: non è partito niente. */
    data object Sparita : EsitoRisposta

    /** L'app non l'ha presa. */
    data object Rifiutata : EsitoRisposta

    /** Consegnata all'app. [conferma] finisce se e quando l'app mostra il messaggio fra quelli dell'utente. */
    class Affidata(val conferma: Deferred<Unit>) : EsitoRisposta
}

/** Chi conserva le notifiche: lo porta un'area sola. */
interface RegistroDelleNotifiche {
    /** Quante ne arrivano in un giorno, in media. Nullo finché non ce n'è uno intero. */
    val alGiorno: Flow<Int?>

    suspend fun decisa(id: Long, decisione: Decisione)

    /** Come sono adesso, nello stesso ordine. Mancano quelle tolte dall'utente, di un'app che non si registra più, o cancellate da chi le ha scritte. */
    suspend fun comeSono(id: List<Long>): List<RigaNotifica>

    /** Lo stesso giudizio due volte lo toglie. → vedi [FiltroDelleNotifiche.giudicata]. */
    suspend fun giudica(id: Long, giudizio: Giudizio): Evento?

    /** Il messaggio nella sua app, o l'app se il collegamento non c'è più. → falso se non c'è nemmeno quella. */
    suspend fun apri(riga: RigaNotifica): Boolean

    /** Dove porta [apri] adesso, e se da qui si può rispondere; nello stesso ordine. */
    suspend fun strade(righe: List<RigaNotifica>): List<Strada>

    /** Manda [tocco] nella chat di [riga], con la risposta che la sua app ha messo nella notifica. Una volta per tocco, e mai da sé. */
    suspend fun rispondi(riga: RigaNotifica, tocco: TestoToccato): EsitoRisposta

    /** Come si legge in un elenco, e per intero nella pressione lunga. */
    fun inUnaRiga(riga: RigaNotifica): String
    fun perIntero(riga: RigaNotifica): String

    /** Com'è portata sulla barra, per chiedere a Filo. Nullo se il suo testo deve restare sul telefono. */
    fun daChiedere(riga: RigaNotifica): CosaTrascinabile?
}
