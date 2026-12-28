package red.filo.app.aree.azioni

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.util.Locale

// Le ore e i giorni come si dicono e come si leggono. Il giorno della settimana c'è sempre: è lì che si vede un errore.

internal fun Long.ora(): ZonedDateTime = Instant.ofEpochMilli(this).atZone(ZoneId.systemDefault())
internal val ZonedDateTime.millis get() = toInstant().toEpochMilli()

private val ORE_MINUTI = DateTimeFormatter.ofPattern("H:mm")
internal fun ZonedDateTime.inOre(): String = format(ORE_MINUTI)
internal fun LocalTime.inOre(): String = format(ORE_MINUTI)

/** «alle 7:00», «all'1:00». */
internal fun alle(ora: LocalTime) = if (ora.hour == 1) "all'${ora.inOre()}" else "alle ${ora.inOre()}"

internal val DayOfWeek.nome: String get() = getDisplayName(TextStyle.FULL, Locale.ITALIAN)

/** «domani, lunedì», «giovedì 31 dicembre». */
internal fun LocalDate.detto(oggi: LocalDate): String = when (ChronoUnit.DAYS.between(oggi, this)) {
    0L -> "oggi, ${dayOfWeek.nome}"
    1L -> "domani, ${dayOfWeek.nome}"
    else -> format(DateTimeFormatter.ofPattern(if (year == oggi.year) "EEEE d MMMM" else "EEEE d MMMM yyyy", Locale.ITALIAN))
}

internal fun durataDetta(secondi: Int): String {
    val pezzi = listOf(secondi / 3600 to ("ora" to "ore"), secondi / 60 % 60 to ("minuto" to "minuti"), secondi % 60 to ("secondo" to "secondi"))
        .filter { it.first > 0 }.map { (n, nomi) -> "$n ${if (n == 1) nomi.first else nomi.second}" }
    return if (pezzi.size < 2) pezzi.joinToString() else pezzi.dropLast(1).joinToString(", ") + " e " + pezzi.last()
}

/** «7», «07:30», «7.30». */
internal fun leggiOra(testo: String?): LocalTime? {
    val (ore, minuti) = Regex("""(\d{1,2})(?:[:.](\d{2}))?""").matchEntire(testo?.trim().orEmpty())?.destructured ?: return null
    return runCatching { LocalTime.of(ore.toInt(), minuti.ifEmpty { "0" }.toInt()) }.getOrNull()
}

private val GIORNI = listOf("lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica").zip(DayOfWeek.entries)

/** Bastano le prime tre lettere: «lun», «giovedì». */
internal fun leggiGiornoDellaSettimana(testo: String): DayOfWeek? =
    chiave(testo).takeIf { it.length >= 3 }?.let { detto -> GIORNI.find { it.first.startsWith(detto) }?.second }

/** I giorni di una sveglia che si ripete. Nullo se una parte non si capisce: una sveglia con un giorno in meno non si mette. */
internal fun leggiRipetizione(testo: String?): Set<DayOfWeek>? {
    val detto = chiave(testo.orEmpty())
    return when (detto) {
        "" -> emptySet()
        "ogni giorno", "tutti i giorni" -> DayOfWeek.entries.toSet()
        "feriali", "giorni feriali" -> DayOfWeek.entries.take(5).toSet()
        "weekend", "fine settimana" -> DayOfWeek.entries.drop(5).toSet()
        else -> testo!!.split(",").map { leggiGiornoDellaSettimana(it) ?: return null }.toSet()
    }
}

internal fun Set<DayOfWeek>.dette(): String = when {
    size == 7 -> "ogni giorno"
    this == DayOfWeek.entries.take(5).toSet() -> "dal lunedì al venerdì"
    else -> sorted().map { it.nome }.let { if (it.size == 1) "ogni ${it[0]}" else "ogni " + it.dropLast(1).joinToString(", ") + " e " + it.last() }
}

internal sealed interface Quando {
    data class Alle(val momento: ZonedDateTime) : Quando

    /** «Domani» detto di notte: può essere la mattina che arriva o quella dopo. */
    data class QualeGiorno(val giorni: List<LocalDate>) : Quando
    data object NonSiCapisce : Quando
}

/** [giorno]: oggi, domani, dopodomani, un giorno della settimana o AAAA-MM-GG; senza, la prossima volta che è quell'ora. */
internal fun quando(ora: LocalTime, giorno: String?, scritta: ZonedDateTime): Quando {
    val oggi = scritta.toLocalDate()
    fun il(data: LocalDate) = data.atTime(ora).atZone(scritta.zone)
    fun prossimo(passo: Long, da: LocalDate) = il(da).let { if (it > scritta) it else il(da.plusDays(passo)) }
    val detto = chiave(giorno.orEmpty())
    return when {
        detto.isEmpty() -> Quando.Alle(prossimo(1, oggi))
        detto == "oggi" -> Quando.Alle(il(oggi))
        detto == "domani" && scritta.hour < 4 -> listOf(oggi, oggi.plusDays(1)).filter { il(it) > scritta }.let { if (it.size == 1) Quando.Alle(il(it[0])) else Quando.QualeGiorno(it) }
        detto == "domani" -> Quando.Alle(il(oggi.plusDays(1)))
        detto == "dopodomani" -> Quando.Alle(il(oggi.plusDays(2)))
        else -> {
            val settimana = leggiGiornoDellaSettimana(detto)
            if (settimana != null) Quando.Alle(prossimo(7, oggi.plusDays((settimana.value - oggi.dayOfWeek.value + 7) % 7L)))
            else try { Quando.Alle(il(LocalDate.parse(giorno!!.trim()))) } catch (_: DateTimeParseException) { Quando.NonSiCapisce }
        }
    }
}
