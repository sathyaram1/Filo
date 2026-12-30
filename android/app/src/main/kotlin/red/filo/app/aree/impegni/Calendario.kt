package red.filo.app.aree.impegni

import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.provider.CalendarContract
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.pulito

/** [inizio] e [fine]: di chi dura tutto il giorno, la mezzanotte di qui. [occupato]: segnato come privato. */
internal data class InCalendario(val id: Long, val titolo: String, val inizio: Long, val fine: Long, val tuttoIlGiorno: Boolean, val luogo: String?, val occupato: Boolean)

/** Il calendario del telefono, in sola lettura. Note e invitati non si leggono nemmeno. */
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
        val (inizio, fine) = da.atStartOfDay(zona).millis to a.plusDays(1).atStartOfDay(zona).millis
        // Un evento di tutto il giorno è scritto in ora di Greenwich: si chiede un giorno in più per parte e si riportano qui.
        val dove = ContentUris.appendId(ContentUris.appendId(Instances.CONTENT_URI.buildUpon(), inizio - UN_GIORNO), fine + UN_GIORNO).build()
        val campi = arrayOf(Instances.EVENT_ID, Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.EVENT_LOCATION, Instances.ACCESS_LEVEL, Instances.STATUS, Instances.SELF_ATTENDEE_STATUS)
        contesto.contentResolver.query(dove, campi, "${Instances.VISIBLE} = 1", null, "${Instances.BEGIN} ASC")?.use { c ->
            buildList {
                while (c.moveToNext()) {
                    if (c.getInt(7) == Events.STATUS_CANCELED && !c.isNull(7) || c.getInt(8) == Attendees.ATTENDEE_STATUS_DECLINED) continue
                    val intero = c.getInt(4) == 1
                    fun qui(millis: Long) = if (intero) millis.locale(ZoneOffset.UTC).toLocalDate().atStartOfDay(zona).millis else millis
                    val privato = c.getInt(6) == Events.ACCESS_PRIVATE || c.getInt(6) == Events.ACCESS_CONFIDENTIAL
                    add(InCalendario(c.getLong(0), c.getString(1)?.pulito().orEmpty().ifEmpty { "Senza titolo" }, qui(c.getLong(2)), qui(c.getLong(3)), intero, c.getString(5)?.pulito()?.ifEmpty { null }, privato))
                }
            }.filter { it.inizio < fine && (it.fine > inizio || it.inizio >= inizio) }
        }.orEmpty()
    }

    fun apri(id: Long): Boolean = runCatching {
        contesto.startActivity(Intent(Intent.ACTION_VIEW, ContentUris.withAppendedId(Events.CONTENT_URI, id)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.isSuccess
}

/** Una riga per giorno, com'è data a chi risponde alla domanda dell'utente: titolo, ore e posto, e di un evento privato solo che è occupato. */
internal fun inParole(eventi: List<InCalendario>, da: LocalDate, a: LocalDate, zona: ZoneId = ZoneId.systemDefault()): String =
    generateSequence(da) { it.plusDays(1) }.takeWhile { it <= a }.joinToString("\n") { giorno ->
        val (inizio, fine) = giorno.atStartOfDay(zona).millis to giorno.plusDays(1).atStartOfDay(zona).millis
        fun ora(millis: Long) = if (millis < inizio) "da prima" else if (millis >= fine) "24:00" else millis.locale(zona).inOre()
        val suoi = eventi.filter { it.inizio < fine && (it.fine > inizio || it.inizio >= inizio) }.map { e ->
            val quando = if (e.tuttoIlGiorno) "tutto il giorno" else "${ora(e.inizio)}-${ora(e.fine)}"
            if (e.occupato) "$quando occupato" else "$quando ${e.titolo}" + e.luogo?.let { " ($it)" }.orEmpty()
        }
        "${giorno.inBreve(giorno.minusYears(1))}: " + suoi.joinToString("; ").ifEmpty { "niente in calendario" }
    }

// Se è una via lo decide una regola e non il modello: gli impegni del calendario escono solo per una domanda dell'utente. Al più
// manca una strada, che si può sempre chiedere.
private val VIA = Regex("""\b(via|viale|v\.le|piazza|p\.za|piazzale|corso|c\.so|largo|vicolo|strada|lungo\w+|contrada|localita|rue|avenue|street|road|calle|avenida|rua|\w*stra(ss|ß)e|platz)\b|\b\d{5}\b""")

internal fun eUnIndirizzo(luogo: String) = !haUnLink(luogo) && VIA.containsMatchIn(red.filo.app.comune.piano(luogo))
