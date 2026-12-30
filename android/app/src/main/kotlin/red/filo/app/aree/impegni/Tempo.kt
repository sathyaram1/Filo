package red.filo.app.aree.impegni

import java.time.DateTimeException
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.normalizza

// L'ora di un impegno: dal detto all'istante, contando da quando il messaggio è arrivato, e dall'istante a come si scrive.

internal fun Long.locale(zona: ZoneId = ZoneId.systemDefault()): ZonedDateTime = Instant.ofEpochMilli(this).atZone(zona)
internal val ZonedDateTime.millis get() = toInstant().toEpochMilli()

/** Il tempo come lo riferisce il modello, senza conti: li fa [momento]. */
internal data class Detto(
    /** «oggi», «domani», «dopodomani», un giorno della settimana, una [data]; vuoto se non è detto. */
    val giorno: String = "",
    val ora: LocalTime? = null,
    /** Per «fra mezz'ora». */
    val fraMinuti: Int? = null,
    /** Falsa se l'ora è stata interpretata. */
    val certa: Boolean = true,
    val parole: String? = null,
    val altre: List<LocalTime> = emptyList(),
    /** Il fuso, se il messaggio ne nomina un altro, e come lo chiama. */
    val zona: ZoneId? = null,
    val citta: String? = null,
)

internal data class Momento(val quando: Long, val dedotta: Boolean)

private val GIORNI = listOf("lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica").zip(DayOfWeek.entries).toMap()

/** [arrivo]: quando e dove era il telefono all'arrivo del messaggio. Nullo se non si capisce, o se a quel punto era già passato. */
internal fun momento(detto: Detto, arrivo: ZonedDateTime): Momento? {
    if (detto.fraMinuti != null) return Momento(arrivo.millis + detto.fraMinuti * 60_000L, dedotta = true).takeIf { detto.fraMinuti > 0 }
    val ora = detto.ora ?: return null
    val zona = detto.zona ?: arrivo.zone
    val oggi = arrivo.withZoneSameInstant(zona).toLocalDate()
    // Nell'ora che non esiste, la notte del cambio, atZone va avanti a quella dopo.
    fun il(giorno: LocalDate) = giorno.atTime(ora).atZone(zona).millis
    val scritto = normalizza(detto.giorno)
    // «Domani» scritto dopo mezzanotte può voler dire la mattina che arriva: si conta il giorno dopo, e lo si scrive per intero.
    val notte = arrivo.hour < 4
    val (quando, sicuro) = when (scritto) {
        "" -> (il(oggi).takeIf { it > arrivo.millis } ?: il(oggi.plusDays(1))) to false
        "oggi" -> il(oggi) to true
        "domani" -> il(oggi.plusDays(1)) to !notte
        "dopodomani" -> il(oggi.plusDays(2)) to !notte
        else -> {
            val giorno = GIORNI[scritto]
            if (giorno != null) il(oggi.plusDays(((giorno.value - oggi.dayOfWeek.value + 6) % 7 + 1).toLong())) to true
            else il(data(detto.giorno.trim(), oggi) ?: return null) to true
        }
    }
    return Momento(quando, dedotta = !detto.certa || !sicuro).takeIf { quando > arrivo.millis && quando < arrivo.millis + PIU_LONTANO }
}

/** «5/1» è il primo 5 gennaio da [oggi] in poi: l'anno chi scrive non lo dice, e il modello lo sbaglia. O AAAA-MM-GG. */
private fun data(testo: String, oggi: LocalDate): LocalDate? = try {
    Regex("""(\d{1,2})/(\d{1,2})""").matchEntire(testo)?.destructured?.let { (g, m) ->
        LocalDate.of(oggi.year, m.toInt(), g.toInt()).let { if (it < oggi) it.plusYears(1) else it }
    } ?: LocalDate.parse(testo)
} catch (_: DateTimeException) { null }

/** Un anno: più in là di così è un errore di lettura. */
private const val PIU_LONTANO = 366L * 24 * 3_600_000

/** AAAA-MM-GGTHH:MM, nell'ora del telefono. */
internal fun leggiMomento(testo: String): Long? = try {
    LocalDateTime.parse(testo.trim().replace(' ', 'T')).atZone(ZoneId.systemDefault()).millis
} catch (_: DateTimeException) { null }

internal fun leggiOra(testo: String): LocalTime? = Regex("""(\d{1,2}):(\d{2})""").matchEntire(testo.trim())?.destructured?.let { (h, m) ->
    try { LocalTime.of(h.toInt() % 24, m.toInt()) } catch (_: DateTimeException) { null }
}

private val ORE = DateTimeFormatter.ofPattern("H:mm")
internal fun ZonedDateTime.inOre(): String = format(ORE)
internal fun LocalTime.inOre(): String = format(ORE)
private fun alle(ora: ZonedDateTime) = if (ora.hour == 1) "all'${ora.inOre()}" else "alle ${ora.inOre()}"

/** «giovedì 31», col mese e l'anno quando non sono questi. */
internal fun LocalDate.inBreve(oggi: LocalDate): String =
    format(DateTimeFormatter.ofPattern(if (year != oggi.year) "EEEE d MMMM yyyy" else if (month != oggi.month) "EEEE d MMMM" else "EEEE d", Locale.ITALIAN))

/** «alle 16:30» se è oggi, «giovedì 31 alle 16:00» se no: mai «domani», che nel filo il giorno dopo vorrebbe dire altro. */
internal fun quandoDetto(quando: Long, adesso: Long): String {
    val ora = quando.locale()
    val oggi = adesso.locale().toLocalDate()
    return if (ora.toLocalDate() == oggi) alle(ora) else "${ora.toLocalDate().inBreve(oggi)} ${alle(ora)}"
}

/** Come [quandoDetto], con ciò che Filo ha dovuto interpretare: «oggi dopo pranzo, verso le 14:00», «alle 15:00 a Lisbona, 16:00 qui». */
internal fun RigaImpegno.quandoDetto(adesso: Long): String {
    val ora = quando.locale()
    val oggi = adesso.locale().toLocalDate()
    val giorno = if (ora.toLocalDate() == oggi) "oggi" else ora.toLocalDate().inBreve(oggi)
    val altrove = zona?.split(" ", limit = 2)?.let { z -> runCatching { quando.locale(ZoneId.of(z[0])) to z.getOrElse(1) { z[0] } }.getOrNull() }?.takeIf { it.first.offset != ora.offset }
    return when {
        altrove != null -> (if (giorno == "oggi") "" else "$giorno ") + "${alle(altrove.first)} a ${altrove.second}, ${ora.inOre()} qui"
        parole != null -> "$giorno $parole, verso le ${ora.inOre()}"
        dedotta -> "$giorno ${alle(ora)}"
        else -> quandoDetto(quando, adesso)
    }
}

/** «Ritiro alle 16:30», «Gita, giovedì 31 alle 7:45». */
internal fun RigaImpegno.scritto(adesso: Long): String = quandoDetto(adesso).let { if (it.startsWith("all")) "$cosa $it" else "$cosa, $it" }

/** Mezz'ora prima, un'ora se c'è un posto da raggiungere; se è tardi dieci minuti, e se è tardi anche per quelli all'ora stessa. */
internal fun quandoAvvisare(quando: Long, conLuogo: Boolean, adesso: Long): Long =
    listOf(if (conLuogo) 60 else 30, 10).map { quando - it * 60_000L }.firstOrNull { it > adesso } ?: quando
