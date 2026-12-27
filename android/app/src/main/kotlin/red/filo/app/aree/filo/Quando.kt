package red.filo.app.aree.filo

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val ORA = DateTimeFormatter.ofPattern("HH:mm", Locale.ITALIAN)
private val GIORNO = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.ITALIAN)
private val GIORNO_E_ANNO = DateTimeFormatter.ofPattern("EEEE d MMMM yyyy", Locale.ITALIAN)

private fun Long.qui() = Instant.ofEpochMilli(this).atZone(ZoneId.systemDefault())

internal fun giorno(quando: Long): LocalDate = quando.qui().toLocalDate()
internal fun ora(quando: Long): String = ORA.format(quando.qui())

/** Un giorno come lo si dice a voce: l'anno solo quando non è questo. */
internal fun nome(giorno: LocalDate, oggi: LocalDate): String = when (giorno) {
    oggi -> "Oggi"
    oggi.minusDays(1) -> "Ieri"
    else -> (if (giorno.year == oggi.year) GIORNO else GIORNO_E_ANNO).format(giorno)
}
