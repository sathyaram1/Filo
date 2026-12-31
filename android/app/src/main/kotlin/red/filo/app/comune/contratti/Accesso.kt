package red.filo.app.comune.contratti

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONObject

/**
 * Il posto: il diritto a usare Filo pagato dall'owner, con un limite a settimana. Lo porta un'area sola, e lo usa chi manda
 * le domande quando non c'è una chiave propria. Quando ripartire e cosa vale lo decide il server, con le stesse regole del PC.
 */
interface Accesso {
    val stato: StateFlow<StatoDelPosto>

    /** I modelli e i fornitori esclusi decisi dall'owner: gli stessi del PC. */
    val regia: StateFlow<Regia>

    /** Per chi chiede adesso: aspetta un posto in arrivo, e riprova se poco fa non ci si era riusciti. */
    suspend fun pronto(): StatoDelPosto

    /** La chiave del posto. Va solo nell'intestazione di una richiesta: mai in un testo, un errore o un registro. */
    fun chiave(): String?

    /** Il servizio ha rifiutato [chiave]. → vero se adesso ce n'è un'altra con cui riprovare. */
    suspend fun rifiutata(chiave: String): Boolean

    /** Il servizio ha rifiutato una domanda per ciò che resta della settimana. → falso se la settimana non è finita. */
    suspend fun finita(): Boolean

    /** Una risposta è stata pagata: quanto resta va riletto. */
    fun consumato()

    /** Chi ha risposto con [modello]. → falso se non doveva: allora è già stato segnalato all'owner. */
    fun haServito(chi: String?, modello: String): Boolean

    /** Chiama [funzione] del server con l'identità anonima di questo telefono, anche senza un posto. Nullo: non è andata, e riprovare può bastare. */
    suspend fun chiedi(funzione: String, dati: JSONObject): JSONObject?
}

sealed interface StatoDelPosto {
    /** Si usa una chiave propria. */
    data object NonServe : StatoDelPosto
    data object InArrivo : StatoDelPosto
    data object Irraggiungibile : StatoDelPosto

    /** [posizione]: nulla se non si sa. */
    data class InLista(val posizione: Int?) : StatoDelPosto

    /**
     * [leggera]: rispondono i modelli più semplici fino a [riparte], perché resta poco o, se [frenata], perché l'owner frena tutti.
     * [quasi]: manca un decimo ad arrivarci, e si ferma già ciò che cede il posto ([Richiesta.cede]).
     */
    data class Dentro(val leggera: Boolean, val riparte: Long, val frenata: Boolean = false, val quasi: Boolean = false) : StatoDelPosto
    data class Finito(val riparte: Long) : StatoDelPosto
    data object Sospeso : StatoDelPosto
}

/** [predefinito] risponde se l'utente non ne sceglie un altro fra i [modelli]; [leggera] dice cosa cambia quando resta poco. */
data class Regia(val modelli: List<ModelloDelPosto>, val predefinito: ModelloDelPosto, val leggera: Leggera, val esclusi: List<String>) {
    /** Chi risponde quando resta poco a chi ha scelto [normale], con le regole del PC (`applica` in `profiloLeggero.js`). */
    fun quandoRestaPoco(normale: ModelloDelPosto) = ModelloDelPosto(
        leggera.id ?: normale.id,
        leggera.sforzo ?: when (leggera.id) { null -> normale.sforzo; normale.id -> "low"; else -> "medium" },
    )
}

/** Ciò che manca è come nel modello normale: senza niente non cambia nulla. */
data class Leggera(val id: String? = null, val sforzo: String? = null)

/** [id]: come lo chiama OpenRouter. [sforzo]: quanto pensa prima di rispondere. */
data class ModelloDelPosto(val id: String, val sforzo: String = "medium") {
    /** «anthropic/claude-opus-5.6» → «Opus 5.6». */
    val nome: String get() = id.substringAfter('/').removePrefix("claude-").split('-').joinToString(" ") { it.replaceFirstChar(Char::uppercase) }

    /** Fra i modelli di Anthropic questi due costano da un decimo a metà degli altri. */
    val consumaPoco: Boolean get() = "haiku" in id || "sonnet" in id
}

// ---- Le frasi: le stesse nella riga, sotto una domanda e nella pagina di Filo.

const val AL_COMPLETO = "Per ora mi usano già in tanti e non posso risponderti. Ti avviso io, è gratis"
const val ADESSO_POSSO = "Adesso posso risponderti"
const val SOSPESO = "Il tuo accesso è sospeso. Chiedi a chi ti ha dato Filo"
const val NON_MI_COLLEGO = "Non riesco a collegarmi. La domanda parte appena ci riesco"
const val CERCA_NEL_BROWSER = "Cerca sul web"
const val USA_UNA_CHIAVE = "Usa una chiave tua"

fun inLista(posizione: Int?) = "sei il ${posizione?.let { "$it°" } ?: "—"}"
fun settimanaFinita(riparte: Long, adesso: Long) = "Per questa settimana ho finito. Riparto ${quando(riparte, adesso)}"

/** Perché le risposte sono più semplici, o niente se non lo sono. Chi è frenato con gli altri può aver usato poco. */
fun StatoDelPosto.Dentro.piuSemplici(adesso: Long): String? = when {
    !leggera -> null
    frenata -> "Risposte più semplici ${finoA(riparte, adesso)}"
    else -> "Resta poco per questa settimana: risposte più semplici ${finoA(riparte, adesso)}"
}

/** «lunedì», «alle 01:00» se è oggi, «giovedì 31 dicembre» se è lontano. Col fuso del telefono. */
fun quando(istante: Long, adesso: Long, zona: ZoneId = ZoneId.systemDefault()): String {
    val allora = Instant.ofEpochMilli(istante).atZone(zona)
    val oggi = Instant.ofEpochMilli(adesso).atZone(zona).toLocalDate()
    val come = when (ChronoUnit.DAYS.between(oggi, allora.toLocalDate())) {
        0L -> "'alle' HH:mm"
        in 1L..6L -> "EEEE"
        else -> "EEEE d MMMM"
    }
    return allora.format(DateTimeFormatter.ofPattern(come, Locale.ITALIAN))
}

fun finoA(istante: Long, adesso: Long) = quando(istante, adesso).let { if (it.startsWith("alle ")) "fino $it" else "fino a $it" }
