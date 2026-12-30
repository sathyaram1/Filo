package red.filo.app.comune

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.TextStyle
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/** Il mese del telefono: il tetto riparte da zero quando cambia il calendario di chi paga. */
class Mese(adesso: Long, zona: ZoneId = ZoneId.systemDefault()) {
    private val giorno: ZonedDateTime = Instant.ofEpochMilli(adesso).atZone(zona)
    val inizio: Long = giorno.toLocalDate().withDayOfMonth(1).atStartOfDay(zona).toInstant().toEpochMilli()
    val fine: Long = giorno.toLocalDate().withDayOfMonth(1).plusMonths(1).atStartOfDay(zona).toInstant().toEpochMilli()
    val nome: String = giorno.month.getDisplayName(TextStyle.FULL, Locale.ITALIAN)
    val numero: String = "${giorno.year}-${giorno.monthValue}"
}

/** Il mese in corso, e quello dopo appena comincia: chi guarda una spesa può restare aperto per settimane. */
fun mesi(adesso: () -> Long): Flow<Mese> = flow {
    while (true) {
        val mese = Mese(adesso())
        emit(mese)
        delay((mese.fine - adesso()).coerceAtLeast(1_000))
    }
}
