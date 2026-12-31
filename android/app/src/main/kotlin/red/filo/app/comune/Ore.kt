package red.filo.app.comune

import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

// Le ore come si scrivono, e il giorno della settimana come si conta: uguali per una sveglia chiesta e per un impegno letto.

private val ORE = DateTimeFormatter.ofPattern("H:mm")
fun ZonedDateTime.inOre(): String = format(ORE)
fun LocalTime.inOre(): String = format(ORE)

/** «alle 7:00», «all'1:00». */
fun alle(ora: LocalTime) = if (ora.hour == 1) "all'${ora.inOre()}" else "alle ${ora.inOre()}"

private val GIORNI = listOf("lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica").zip(DayOfWeek.entries)

/** Bastano le prime tre lettere: «lun», «giovedì». */
fun giornoDellaSettimana(testo: String): DayOfWeek? = normalizza(testo).takeIf { it.length >= 3 }?.let { detto -> GIORNI.find { it.first.startsWith(detto) }?.second }

/** Il primo [giorno] a quell'ora dopo [da]: detto di giovedì mattina, «giovedì alle 18» è oggi. */
fun prossimo(giorno: DayOfWeek, ora: LocalTime, da: ZonedDateTime): ZonedDateTime {
    val primo = da.toLocalDate().plusDays((giorno.value - da.dayOfWeek.value + 7) % 7L)
    return primo.atTime(ora).atZone(da.zone).let { if (it > da) it else primo.plusDays(7).atTime(ora).atZone(da.zone) }
}
