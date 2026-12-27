package red.filo.app.aree.chiedi

import java.util.Locale
import kotlin.math.ceil
import okio.utf8Size

/** Dollari per milione di token, cioè milionesimi di dollaro per token. */
internal data class Prezzi(val ingresso: Double, val scrittura: Double, val lettura: Double, val uscita: Double)

/** I token di una chiamata, come li conta Anthropic. */
internal data class Uso(val nuovi: Long = 0, val scritti: Long = 0, val letti: Long = 0, val uscita: Long = 0, val ricerche: Long = 0) {
    val ingresso get() = nuovi + scritti + letti
}

/**
 * I modelli fra cui si sceglie: solo di Anthropic, e solo comprati da lei. Nomi, prezzi e velocità relativa sono quelli della
 * documentazione letta il 27/12/2026 (platform.claude.com/docs, «Pricing» e «Models overview»): cambiano solo qui.
 */
enum class ModelloClaude(
    internal val id: String,
    val nome: String,
    val adatto: String,
    /** Finché su questo telefono non c'è una misura. */
    val velocita: String,
    internal val prezzi: Prezzi,
    /** Haiku costa di più quando la domanda supera i 100.000 token. */
    internal val prezziLunghi: Prezzi? = null,
) {
    OPUS("claude-opus-5-6", "Opus 5.6", "preciso", "più lento", Prezzi(4.0, 5.0, 0.20, 20.0)),
    SONNET("claude-sonnet-5-6", "Sonnet 5.6", "per tutti i giorni", "veloce", Prezzi(2.0, 2.5, 0.10, 10.0)),
    HAIKU("claude-haiku-5-5", "Haiku 5.5", "cose semplici", "il più veloce", Prezzi(0.10, 0.125, 0.01, 0.50), Prezzi(0.50, 0.625, 0.05, 2.50)),
    FABLE("claude-fable-5-2", "Fable 5.2", "domande difficili", "più lento", Prezzi(8.0, 10.0, 0.20, 40.0)),
    ;

    /** In milionesimi di dollaro. */
    internal fun costo(uso: Uso): Long {
        val p = prezziLunghi?.takeIf { uso.ingresso > SOGLIA_LUNGA } ?: prezzi
        val token = uso.nuovi * p.ingresso + uso.scritti * p.scrittura + uso.letti * p.lettura + uso.uscita * p.uscita
        return ceil(token).toLong() + uso.ricerche * UNA_RICERCA
    }

    internal companion object {
        const val SOGLIA_LUNGA = 100_000L

        /** 10 $ ogni mille ricerche sul web. */
        const val UNA_RICERCA = 10_000L

        fun di(id: String?): ModelloClaude? = entries.find { it.name == id || it.id == id }
    }
}

internal const val UN_DOLLARO = 1_000_000L

/** «0,03 $», «20 $», con lo spazio che non va a capo. Sotto il centesimo non si scrive zero: qualcosa è costato. */
internal fun dollari(micro: Long): String = when {
    micro in 1 until UN_DOLLARO / 100 -> "meno di 0,01\u00A0$"
    micro % UN_DOLLARO == 0L -> "${micro / UN_DOLLARO}\u00A0$"
    else -> String.format(Locale.ITALY, "%.2f\u00A0$", micro / UN_DOLLARO.toDouble())
}

/** Il tetto è in dollari interi. */
internal fun dollari(tetto: Int): String = dollari(tetto * UN_DOLLARO)

internal fun circa(micro: Long): String = dollari(micro).let { if (it.startsWith("meno")) it else "circa $it" }

/**
 * I token di un testo, prima che li conti Anthropic: la sua documentazione ne dà uno ogni due caratteri e mezzo. Si contano i
 * byte, che in cirillico o in cinese sono due o tre a lettera: anche lì i token sono di più. [altri]: i byte di ciò che gli sta intorno.
 */
internal fun tokenDi(testo: String, altri: Int = 0): Long = tokenDi(testo.utf8Size() + altri)
internal fun tokenDi(byte: Long): Long = byte * 2 / 5 + 1
