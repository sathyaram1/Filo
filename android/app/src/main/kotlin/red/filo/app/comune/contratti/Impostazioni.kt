package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/** Le impostazioni di tutta l'app. Ognuna la dichiara la sua area, con tipo e valore di partenza. */
interface Impostazioni {
    fun <T : Any> leggi(impostazione: Impostazione<T>): T

    /** Il valore di adesso e poi ogni cambio, da qualunque parte venga. */
    fun <T : Any> flusso(impostazione: Impostazione<T>): Flow<T>

    fun <T : Any> scrivi(impostazione: Impostazione<T>, valore: T)

    /** Torna al valore di partenza. */
    fun azzera(impostazione: Impostazione<*>)
}

/**
 * [chiave]: unica in tutta l'app, col nome dell'area davanti (`casa.sfondo`). [segreta]: non esce col file dei dati.
 * Un valore salvato che non si legge più, o che la scelta non ha più, vale come quello di partenza.
 */
class Impostazione<T : Any> private constructor(
    val chiave: String,
    val partenza: T,
    val segreta: Boolean,
    private val daTesto: (String) -> T?,
) {
    fun inTesto(valore: T): String = if (valore is Enum<*>) valore.name else valore.toString()

    fun daTesto(testo: String?): T = testo?.let(daTesto) ?: partenza

    companion object {
        fun siNo(chiave: String, partenza: Boolean) = Impostazione(chiave, partenza, false, String::toBooleanStrictOrNull)

        fun intero(chiave: String, partenza: Int, fra: IntRange = Int.MIN_VALUE..Int.MAX_VALUE) =
            Impostazione(chiave, partenza, false) { t -> t.toIntOrNull()?.takeIf { it in fra } }

        fun testo(chiave: String, partenza: String = "", segreta: Boolean = false) = Impostazione(chiave, partenza, segreta) { it }

        inline fun <reified E : Enum<E>> scelta(chiave: String, partenza: E) = scelta(chiave, partenza, enumValues<E>().toList())

        fun <E : Enum<E>> scelta(chiave: String, partenza: E, scelte: List<E>) =
            Impostazione(chiave, partenza, false) { t -> scelte.find { it.name == t } }
    }
}
