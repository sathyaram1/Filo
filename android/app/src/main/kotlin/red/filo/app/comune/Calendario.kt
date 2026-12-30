package red.filo.app.comune

import android.content.ContentUris
import android.content.Intent
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** [inizio] e [fine]: di chi dura tutto il giorno, la mezzanotte di qui. [occupato]: segnato come privato. */
internal data class InCalendario(val id: Long, val titolo: String, val inizio: Long, val fine: Long, val tuttoIlGiorno: Boolean, val luogo: String?, val occupato: Boolean)

/** Il calendario del telefono, in sola lettura: lo leggono gli impegni e il riquadro di casa. Note e invitati non si leggono nemmeno. */
internal class Calendario(private val servizi: Servizi) {
    private val contesto get() = servizi.contesto
    fun siLegge() = servizi.permessi.stato(Permesso.CALENDARIO) == StatoPermesso.DATO

    /** I nomi di quelli che l'utente tiene visibili: gli altri li ha nascosti lui. */
    suspend fun nomi(): List<String> = withContext(Dispatchers.IO) {
        contesto.contentResolver.query(Calendars.CONTENT_URI, arrayOf(Calendars.CALENDAR_DISPLAY_NAME), "${Calendars.VISIBLE} = 1", null, null)?.use { c ->
            buildList { while (c.moveToNext()) c.getString(0)?.pulito()?.ifEmpty { null }?.let(::add) }
        }.orEmpty().distinct()
    }

    /** Quelli che toccano i giorni [da]..[a], tolti i cancellati, i rifiutati e quelli dei calendari nascosti. */
    suspend fun eventi(da: LocalDate, a: LocalDate, zona: ZoneId = ZoneId.systemDefault()): List<InCalendario> = withContext(Dispatchers.IO) {
        fun mezzanotte(giorno: LocalDate) = giorno.atStartOfDay(zona).toInstant().toEpochMilli()
        val (inizio, fine) = mezzanotte(da) to mezzanotte(a.plusDays(1))
        // Un evento di tutto il giorno è scritto in ora di Greenwich: si chiede un giorno in più per parte e si riportano qui.
        val dove = ContentUris.appendId(ContentUris.appendId(Instances.CONTENT_URI.buildUpon(), inizio - UN_GIORNO), fine + UN_GIORNO).build()
        val campi = arrayOf(Instances.EVENT_ID, Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.EVENT_LOCATION, Instances.ACCESS_LEVEL, Instances.STATUS, Instances.SELF_ATTENDEE_STATUS)
        contesto.contentResolver.query(dove, campi, "${Instances.VISIBLE} = 1", null, "${Instances.BEGIN} ASC")?.use { c ->
            buildList {
                while (c.moveToNext()) {
                    if (c.getInt(7) == Events.STATUS_CANCELED && !c.isNull(7) || c.getInt(8) == Attendees.ATTENDEE_STATUS_DECLINED) continue
                    val intero = c.getInt(4) == 1
                    fun qui(millis: Long) = if (intero) mezzanotte(Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).toLocalDate()) else millis
                    val privato = c.getInt(6) == Events.ACCESS_PRIVATE || c.getInt(6) == Events.ACCESS_CONFIDENTIAL
                    add(InCalendario(c.getLong(0), c.getString(1)?.pulito().orEmpty().ifEmpty { "Senza titolo" }, qui(c.getLong(2)), qui(c.getLong(3)), intero, c.getString(5)?.pulito()?.ifEmpty { null }, privato))
                }
            }.filter { it.inizio < fine && (it.fine > inizio || it.inizio >= inizio) }
        }.orEmpty()
    }

    fun apri(id: Long): Boolean = runCatching {
        contesto.startActivity(Intent(Intent.ACTION_VIEW, ContentUris.withAppendedId(Events.CONTENT_URI, id)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.isSuccess

    private companion object {
        const val UN_GIORNO = 86_400_000L
    }
}
