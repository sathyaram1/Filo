package red.filo.app.aree.impegni

import android.content.ContentUris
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
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.Bozza
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.inOre
import red.filo.app.comune.piano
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

/** «Sono libero giovedì?»: la strada da cui gli impegni del calendario escono dal telefono, e solo quelli dei giorni chiesti. */
internal class LeggiCalendario(private val servizi: Servizi, private val calendario: Calendario, private val agenda: Agenda) : Azione {
    override val nome = NOME
    override val descrizione = "Legge gli impegni dell'utente nel calendario del telefono e i suoi promemoria di Filo, nei giorni chiesti. Solo se la domanda parla dei suoi impegni. " +
        "Rispondi con gli impegni, gli spazi vuoti e il nome dei calendari letti. Un giorno vuoto è «non hai niente in calendario», mai «sei libero»: un calendario che non sta sul telefono Filo non lo vede."
    override val parametri = listOf(Parametro("dal", "Il primo giorno, AAAA-MM-GG"), Parametro("al", "L'ultimo giorno compreso, AAAA-MM-GG. Al più $AL_PIU giorni", obbligatorio = false))
    override val costo = Costo.IN_CHAT
    override val senzaRete = true
    override val portaDentro = true

    private fun JSONObject.giorno(nome: String) = runCatching { LocalDate.parse(optString(nome)) }.getOrNull()

    override fun cosaSuccede(argomenti: JSONObject): String {
        fun detto(nome: String) = if (argomenti.isNull(nome)) null else argomenti.giorno(nome)?.inBreve(agenda.adesso().locale().toLocalDate()) ?: argomenti.optString(nome)
        return "Leggere il calendario: " + listOfNotNull(detto("dal"), detto("al")).distinct().joinToString(" - ")
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val da = argomenti.giorno("dal") ?: return EsitoAzione.NonRiuscita("Di quale giorno?")
        val a = (argomenti.giorno("al") ?: da).coerceAtLeast(da)
        if (a >= da.plusDays(AL_PIU)) return EsitoAzione.NonRiuscita("Posso leggere al più $AL_PIU giorni per volta")
        val chiesto = argomenti.optBoolean(CONSENTI)
        if (!calendario.siLegge()) {
            if (!chiesto || servizi.permessi.chiedi(Permesso.CALENDARIO) != StatoPermesso.DATO) {
                val si = Seguito("Consenti", nome, JSONObject(argomenti.toString()).put(CONSENTI, true).toString())
                return EsitoAzione.NonRiuscita(if (chiesto) "Senza il calendario non posso saperlo" else "Per risponderti devo leggere il calendario", listOf(si), aspetta = true)
            }
        }
        if (chiesto && riparte()) return EsitoAzione.Fatta("Leggo il calendario")
        val nomi = calendario.nomi()
        val letti = if (nomi.isEmpty()) "Su questo telefono non c'è nessun calendario." else "Calendari letti: ${nomi.joinToString(", ")}.\n" + inParole(calendario.eventi(da, a), da, a)
        val (escono, restano) = agenda.tutti.first().filter { it.siRicorda && !it.saltato && it.quando.locale().toLocalDate() in da..a }.partition { agenda.esce(it) }
        return EsitoAzione.Fatta(listOfNotNull(
            letti, escono.takeIf { it.isNotEmpty() }?.joinToString("\n", "Promemoria di Filo:\n") { it.scritto(agenda.adesso()) },
            // Se no la risposta sarebbe «non hai niente», che è falso.
            restano.takeIf { it.isNotEmpty() }?.let { "Promemoria che restano sul telefono, e che non vedi: ${it.size}. L'utente li trova nel filo." },
        ).joinToString("\n"))
    }

    /** Dopo il sì la domanda riparte da sola, al posto di quella rimasta senza risposta. → falso se non c'è più. */
    private suspend fun riparte(): Boolean {
        val filo = servizi.filo
        val domande = servizi.aree.domande ?: return false
        val eventi = filo.flusso(300).first()
        fun CosaNelFilo.aspetta() = this is CosaNelFilo.Azione && seguiti.any { it.azione == NOME }
        val id = (eventi.lastOrNull { it.cosa.aspetta() }?.cosa as? CosaNelFilo.Azione)?.domanda ?: return false
        val evento = filo.leggi(id) ?: return false
        val domanda = evento.cosa as? CosaNelFilo.Domanda ?: return false
        eventi.filter { (it.cosa as? CosaNelFilo.Risposta)?.domanda == id || it.cosa.aspetta() && (it.cosa as CosaNelFilo.Azione).domanda == id }.forEach { filo.togli(it.id) }
        filo.togli(id)
        domande.manda(Bozza.Contenuto(domanda.testo, domanda.allegati), evento.quando)
        return true
    }

    private companion object {
        const val NOME = "leggi_calendario"
        const val AL_PIU = 31L
    }
}

// Se è una via lo decide una regola e non il modello: gli impegni del calendario escono solo per una domanda dell'utente. Al più
// manca una strada, che si può sempre chiedere.
private val VIA = Regex("""\b(via|viale|v\.le|piazza|p\.za|piazzale|corso|c\.so|largo|vicolo|strada|lungo\w+|contrada|localita|rue|avenue|street|road|calle|avenida|rua|\w*stra(ss|ß)e|platz)\b|\b\d{5}\b""")

internal fun eUnIndirizzo(luogo: String) = !haUnLink(luogo) && VIA.containsMatchIn(piano(luogo))
