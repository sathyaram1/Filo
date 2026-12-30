package red.filo.app.comune

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import red.filo.app.comune.archivio.Spesa

// Come Filo scrive ciò che più aree mostrano: una regola sola, o la stessa cosa si legge in due modi.

/** In testa a un elenco: «Oggi», «Ieri», «Mercoledì 11 marzo», con l'anno se è un altro. */
fun LocalDate.inTesta(oggi: LocalDate = LocalDate.now()): String = when (this) {
    oggi -> "Oggi"
    oggi.minusDays(1) -> "Ieri"
    else -> format(DateTimeFormatter.ofPattern(if (year == oggi.year) "EEEE d MMMM" else "EEEE d MMMM yyyy", Locale.ITALIAN)).replaceFirstChar { it.uppercase() }
}

/** «10 minuti», «1 ora, 2 minuti e 30 secondi». */
fun durataDetta(secondi: Int): String {
    val pezzi = listOf(secondi / 3600 to ("ora" to "ore"), secondi / 60 % 60 to ("minuto" to "minuti"), secondi % 60 to ("secondo" to "secondi"))
        .filter { it.first > 0 }.map { (n, nomi) -> "$n ${if (n == 1) nomi.first else nomi.second}" }
    return if (pezzi.size < 2) pezzi.joinToString() else pezzi.dropLast(1).joinToString(", ") + " e " + pezzi.last()
}

/** Le spese si contano in milionesimi di dollaro. */
const val UN_DOLLARO = 1_000_000L

/** Da milionesimi di dollaro: «0,03 $», «20 $», con lo spazio che non va a capo. Sotto il centesimo non si scrive zero: qualcosa è costato. */
fun dollari(micro: Long): String = when {
    micro in 1 until 10_000 -> "meno di 0,01\u00A0$"
    micro % 1_000_000 == 0L -> "${micro / 1_000_000}\u00A0$"
    else -> String.format(Locale.ITALY, "%.2f\u00A0$", micro / 1e6)
}

fun circa(micro: Long): String = dollari(micro).let { if (it.startsWith("meno")) it else "circa $it" }

val Spesa.scritta: String get() = if (stimata) circa(microdollari) else dollari(microdollari)

/** Come si mostra un testo di altri: senza i segni che non si vedono, e senza quelli che girano la scrittura e fanno leggere «fdp.exe» al contrario. */
fun String.pulito(): String = buildString {
    var i = 0
    while (i < this@pulito.length) {
        val c = this@pulito.codePointAt(i)
        i += Character.charCount(c)
        when (Character.getType(c).toByte()) {
            Character.FORMAT, Character.PRIVATE_USE, Character.SURROGATE, Character.UNASSIGNED -> Unit
            Character.CONTROL, Character.LINE_SEPARATOR, Character.PARAGRAPH_SEPARATOR, Character.SPACE_SEPARATOR -> if (!endsWith(' ')) append(' ')
            else -> appendCodePoint(c)
        }
    }
}.trim()
