package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/** Le impostazioni di tutta l'app. Ognuna la dichiara la sua area, con tipo e valore di partenza. */
interface Impostazioni {
    fun <T : Any> leggi(impostazione: Impostazione<T>): T

    /** Il valore di adesso e poi ogni cambio, da qualunque parte venga. */
    fun <T : Any> flusso(impostazione: Impostazione<T>): Flow<T>

    /** → il valore rimasto: un numero oltre i limiti si tiene al limite, e chi l'ha chiesto deve poterlo dire. */
    fun <T : Any> scrivi(impostazione: Impostazione<T>, valore: T): T

    /** Torna al valore di partenza. */
    fun azzera(impostazione: Impostazione<*>)

    /** Se qualcuno l'ha toccata: una scelta uguale a quella di partenza è comunque una scelta. */
    fun scritta(impostazione: Impostazione<*>): Boolean
}

/**
 * Cosa fa un'impostazione quando rientra dal file dei dati. Una mai toccata su questo telefono prende il valore del file e
 * una toccata tiene il suo, salvo quelle che allenterebbero una protezione.
 */
enum class Rientro {
    COSI_COM_E,

    /** Un tetto di spesa: fra il telefono e il file vince il numero più basso. */
    IL_PIU_BASSO,

    /** Manda qualcosa fuori dal telefono: un file non l'accende, e la schermata la elenca fra le cose da riaccendere. */
    DA_RIACCENDERE,
}

/**
 * [chiave]: unica in tutta l'app, col nome dell'area davanti (`casa.sfondo`). [segreta]: non esce col file dei dati.
 * Un valore salvato che non si legge più, o che la scelta non ha più, vale come quello di partenza.
 */
class Impostazione<T : Any> private constructor(
    val chiave: String,
    val partenza: T,
    val segreta: Boolean,
    val rientro: Rientro,
    private val tieni: (T) -> T?,
    private val daTesto: (String) -> T?,
) {
    init {
        require(tieni(partenza) == partenza) { "$chiave: il valore di partenza è fuori da quelli ammessi" }
    }

    /** Ciò che si salva davvero di [valore]. Una scelta che non c'è non ha un'alternativa vicina: si rifiuta. */
    fun ammesso(valore: T): T = requireNotNull(tieni(valore)) { "$chiave non può valere $valore" }

    fun inTesto(valore: T): String = if (valore is Enum<*>) valore.name else valore.toString()

    fun daTesto(testo: String?): T = testo?.let(daTesto) ?: partenza

    companion object {
        fun siNo(chiave: String, partenza: Boolean, rientro: Rientro = Rientro.COSI_COM_E) =
            Impostazione(chiave, partenza, false, rientro, { it }, String::toBooleanStrictOrNull)

        fun intero(chiave: String, partenza: Int, fra: IntRange = Int.MIN_VALUE..Int.MAX_VALUE, rientro: Rientro = Rientro.COSI_COM_E) =
            Impostazione(chiave, partenza, false, rientro, { it.coerceIn(fra) }) { t -> t.toIntOrNull()?.takeIf { it in fra } }

        fun testo(chiave: String, partenza: String = "", segreta: Boolean = false) =
            Impostazione(chiave, partenza, segreta, Rientro.COSI_COM_E, { it }) { it }

        inline fun <reified E : Enum<E>> scelta(chiave: String, partenza: E) = scelta(chiave, partenza, enumValues<E>().toList())

        fun <E : Enum<E>> scelta(chiave: String, partenza: E, scelte: List<E>) =
            Impostazione(chiave, partenza, false, Rientro.COSI_COM_E, { it.takeIf(scelte::contains) }) { t -> scelte.find { it.name == t } }
    }
}
