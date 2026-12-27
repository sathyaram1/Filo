package red.filo.app.aree.dati

import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

// Numeri, date e misure come li legge chi usa il telefono.

internal fun Long.scritto(): String = NumberFormat.getIntegerInstance(Locale.ITALIAN).format(this)

/** Con un decimale solo sotto i dieci: «8,4 MB», «85 MB». */
internal fun misura(byte: Long): String = when {
    byte < 100_000 -> "${maxOf(1, byte / 1000)} KB"
    byte < 10_000_000 -> String.format(Locale.ITALIAN, "%.1f MB", byte / 1e6)
    byte < 1_000_000_000 -> "${byte / 1_000_000} MB"
    else -> String.format(Locale.ITALIAN, "%.1f GB", byte / 1e9)
}

private fun Long.locale() = Instant.ofEpochMilli(this).atZone(ZoneId.systemDefault())

/** [vicino]: «oggi» e «ieri» dove si parla, la data intera dove il testo resta scritto e domani sarebbe falso. */
internal fun giorno(quando: Long, vicino: Boolean = true, oggi: LocalDate = LocalDate.now()): String {
    val data = quando.locale().toLocalDate()
    return when {
        vicino && data == oggi -> "oggi"
        vicino && data == oggi.minusDays(1) -> "ieri"
        else -> (if (data.dayOfMonth == 1) "1° " else "${data.dayOfMonth} ") +
            data.format(DateTimeFormatter.ofPattern(if (data.year == oggi.year) "MMMM" else "MMMM yyyy", Locale.ITALIAN))
    }
}

internal fun ora(quando: Long): String = quando.locale().format(DateTimeFormatter.ofPattern("H:mm", Locale.ITALIAN))

/** La preposizione davanti a un giorno: «dal 14 aprile», «dall'8 aprile», «da ieri». */
private fun conPreposizione(semplice: String, col: String, giorno: String) = when {
    !giorno.first().isDigit() -> "$semplice $giorno"
    giorno.startsWith("8 ") || giorno.startsWith("11 ") -> "${col}l'$giorno"
    else -> "$col $giorno"
}

internal fun dal(giorno: String) = conPreposizione("da", "dal", giorno)
internal fun al(giorno: String) = conPreposizione("a", "al", giorno)
internal fun del(giorno: String) = conPreposizione("di", "del", giorno)

internal fun fraGiorni(dal: Long, al: Long, vicino: Boolean = true): String {
    val (primo, ultimo) = giorno(dal, vicino) to giorno(al, vicino)
    return if (primo == ultimo) (if (primo.first().isDigit()) del(primo) else "di $primo") else "${dal(primo)} ${al(ultimo)}"
}

internal fun elenco(cose: List<String>): String = if (cose.size < 2) cose.joinToString() else cose.dropLast(1).joinToString() + " e " + cose.last()
