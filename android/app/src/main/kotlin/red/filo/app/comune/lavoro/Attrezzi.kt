package red.filo.app.comune.lavoro

import android.os.SystemClock
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONObject
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro

/** Ciò che sta fuori dall'app, e che nelle prove è finto. */
internal class Attrezzi(
    /** Se Filo è sullo schermo. */
    val davanti: StateFlow<Boolean>,
    val tornaLaRete: Flow<Unit>,
    val avvisi: Avvisi,
    val ora: () -> Long = SystemClock::elapsedRealtime,
    val dove: CoroutineContext = Dispatchers.Main.immediate,
)

/** Le notifiche del telefono di un compito: tutte portano al suo posto nel filo. */
internal interface Avvisi {
    /** Si possono mostrare. Senza, da fuori Filo non si lavora: nessuno saprebbe cosa succede. */
    fun ci(): Boolean

    /** Filo continua mentre l'utente è altrove: lo dice, e chiede ad Android di non chiuderlo. */
    fun lavora(evento: Long, testo: String)
    fun smetti()

    /** Serve l'utente, o è finito. */
    fun serve(evento: Long, testo: String)
    fun togli()

    /** Per chi dice già tutto altrove. */
    object Nessuno : Avvisi {
        override fun ci() = false
        override fun lavora(evento: Long, testo: String) = Unit
        override fun smetti() = Unit
        override fun serve(evento: Long, testo: String) = Unit
        override fun togli() = Unit
    }
}

/** Ciò che il modello può chiedere dentro un compito. Non sono azioni di Filo: le esegue solo il [Giro], coi suoi limiti. */
internal class Strumento(override val nome: String, override val descrizione: String, override val parametri: List<Parametro> = emptyList()) : Azione {
    override val costo = Costo.IN_CHAT
    override suspend fun esegui(argomenti: JSONObject): EsitoAzione = EsitoAzione.NonRiuscita("Qui non si può")
}
