package red.filo.app.aree.file

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth

/** I giorni di cui parla una frase. [larghi]: quelli attorno, per chi ricorda male. [detto]: «di sabato», «del 12 ottobre». */
internal class Quando(val giorni: List<ClosedRange<LocalDate>>, val detto: String, val larghi: ClosedRange<LocalDate>? = null) {
    constructor(giorno: LocalDate, detto: String) : this(listOf(giorno..giorno), detto)

    /** 0 se è uno di quei giorni, 1 se è lì vicino, -1 se no. */
    fun posto(giorno: LocalDate?): Int = when {
        giorno == null -> -1
        giorni.any { giorno in it } -> 0
        larghi != null && giorno in larghi -> 1
        else -> -1
    }
}

internal val SETTIMANA = listOf("lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica")
internal val SETTIMANA_DETTA = listOf("lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica")
internal val MESI = listOf("gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre")

private val NUMERI = mapOf("un" to 1, "uno" to 1, "una" to 1, "due" to 2, "tre" to 3, "quattro" to 4, "cinque" to 5, "sei" to 6, "sette" to 7, "otto" to 8, "nove" to 9, "dieci" to 10)
private val SCORSO = setOf("scorso", "scorsa", "passato", "passata")
private val OGGI = setOf("oggi", "ogi", "stamattina", "stamani", "stanotte", "stasera", "odierno")
private val IERI = setOf("ieri", "iri", "iei", "leri")
private val MOMENTI = setOf("sera", "mattina", "notte", "pomeriggio")
private val DATA = Regex("(?<![\\d/.-])(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{4}|\\d{2}))?(?![\\d/-])|(?<![\\d/.-])(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})(?!\\d)")

/** «12/10» o «12.10.2026»: si toglie prima di dividere in parole, perché i segni lì si perdono. → il testo che resta. */
internal fun dataScritta(testo: String, oggi: LocalDate): Pair<String, Quando?> {
    for (trovata in DATA.findAll(testo)) {
        val pezzi = trovata.groupValues.drop(1).filter { it.isNotEmpty() }.map { it.toInt() }
        val anno = pezzi.getOrNull(2)?.let { if (it < 100) 2000 + it else it }
        val giorno = giornoDi(pezzi[0], pezzi[1], anno, oggi) ?: continue
        return testo.removeRange(trovata.range) to Quando(giorno, "del ${inFrase(giorno, oggi)}")
    }
    return testo to null
}

/**
 * Il giorno detto da [parole], tolte via via da lì. [capita]: riconosce una parola anche scritta male, o a metà se è l'ultima.
 * Di più d'uno vale il primo.
 */
internal fun quandoDetto(parole: MutableList<String>, oggi: LocalDate, capita: (scritta: String, giuste: Collection<String>) -> String?): Quando? {
    fun togli(da: Int, a: Int, quando: Quando) = quando.also { repeat(a - da + 1) { parole.removeAt(da) } }
    fun dopo(i: Int) = parole.getOrNull(i + 1)
    fun prima(i: Int) = parole.getOrNull(i - 1)
    for (i in parole.indices) {
        val p = parole[i]
        if (p in OGGI) return togli(i, if (dopo(i) in MOMENTI) i + 1 else i, Quando(oggi, "di oggi"))
        if (p == "altroieri" || p == "altrieri") return togli(i, i, altroieri(oggi))
        if (p in IERI) {
            if (prima(i) == "altro") return togli(i - 1, i, altroieri(oggi))
            if (dopo(i) == "altro") return togli(i, i + 1, altroieri(oggi))
            return togli(i, if (dopo(i) in MOMENTI) i + 1 else i, Quando(oggi.minusDays(1), "di ieri"))
        }
        if (dopo(i) == "settimana" && (p == "fine")) return togli(i, if (parole.getOrNull(i + 2) in SCORSO) i + 2 else i + 1, fineSettimana(oggi))
        if (p == "weekend") return togli(i, if (dopo(i) in SCORSO) i + 1 else i, fineSettimana(oggi))

        // «tre giorni fa», «una settimana fa», «qualche giorno fa».
        if (parole.getOrNull(i + 2) == "fa") {
            val quanti = NUMERI[p] ?: p.toIntOrNull()?.takeIf { it in 1..400 }
            val unita = capita(dopo(i)!!, listOf("giorno", "giorni", "settimana", "settimane", "mese", "mesi", "anno", "anni"))
            if (quanti != null && unita != null) return togli(i, i + 2, fa(quanti, unita, "di $p $unita fa", oggi))
            if (p == "qualche" && unita == "giorno") return togli(i, i + 2, Quando(listOf(oggi.minusDays(7)..oggi.minusDays(2)), "di qualche giorno fa"))
        }

        // Prima o dopo: «la scorsa settimana», «il mese scorso», «questa settimana», «l'ultimo mese».
        val quale = listOf(prima(i), dopo(i)).indexOfFirst { it in SCORSO || it == "ultimo" || it == "ultima" }.let { if (it < 0 && prima(i) in setOf("questa", "questo", "quest")) 0 else it }
        val tempo = if (quale < 0) null else capita(p, listOf("settimana", "mese", "anno"))
        if (tempo != null) {
            val come = if (quale == 0) prima(i)!! else dopo(i)!!
            return togli(if (quale == 0) i - 1 else i, if (quale == 0) i else i + 1, periodo(tempo, come, oggi))
        }

        capita(p, SETTIMANA)?.let { nome ->
            val scorso = dopo(i) in SCORSO
            return togli(i, if (scorso || dopo(i) in MOMENTI) i + 1 else i, giornoDellaSettimana(SETTIMANA.indexOf(nome), scorso, oggi))
        }
        capita(p, MESI)?.let { nome ->
            val mese = MESI.indexOf(nome) + 1
            val anno = dopo(i)?.toIntOrNull()?.takeIf { it in 1990..oggi.year }
            val giorno = prima(i)?.toIntOrNull()?.let { giornoDi(it, mese, anno, oggi) }
            val a = if (anno != null) i + 1 else i
            if (giorno != null) return togli(i - 1, a, Quando(giorno, "del ${inFrase(giorno, oggi)}"))
            val questo = YearMonth.of(anno ?: if (mese > oggi.monthValue) oggi.year - 1 else oggi.year, mese)
            return togli(i, if (anno == null && dopo(i) in SCORSO) i + 1 else a, Quando(listOf(questo.atDay(1)..questo.atEndOfMonth()), "di $nome" + if (anno != null) " $anno" else ""))
        }
    }
    return null
}

private fun altroieri(oggi: LocalDate) = Quando(oggi.minusDays(2), "dell'altro ieri")

private fun fineSettimana(oggi: LocalDate): Quando {
    val sabato = if (oggi.dayOfWeek == DayOfWeek.SUNDAY) oggi.minusDays(1) else ultimo(5, oggi)
    return Quando(listOf(sabato..sabato.plusDays(1)), "del fine settimana")
}

private fun fa(quanti: Int, unita: String, detto: String, oggi: LocalDate): Quando = when (unita) {
    "giorno", "giorni" -> Quando(oggi.minusDays(quanti.toLong()), detto)
    "settimana", "settimane" -> oggi.minusWeeks(quanti.toLong()).let { Quando(listOf(it.minusDays(1)..it.plusDays(1)), detto, it.minusDays(3)..it.plusDays(3)) }
    "mese", "mesi" -> oggi.minusMonths(quanti.toLong()).let { Quando(listOf(it.minusDays(7)..it.plusDays(7)), detto, it.minusDays(15)..it.plusDays(15)) }
    else -> oggi.minusYears(quanti.toLong()).let { Quando(listOf(it.minusDays(45)..it.plusDays(45)), detto) }
}

private fun periodo(tempo: String, come: String, oggi: LocalDate): Quando {
    val lunedi = oggi.minusDays(oggi.dayOfWeek.ordinal.toLong())
    val scorso = come in SCORSO
    val ultimo = come == "ultimo" || come == "ultima"
    return when (tempo) {
        "settimana" -> when {
            scorso -> Quando(listOf(lunedi.minusDays(7)..lunedi.minusDays(1)), "della settimana scorsa", lunedi.minusDays(9)..lunedi.plusDays(1))
            ultimo -> Quando(listOf(oggi.minusDays(7)..oggi), "dell'ultima settimana")
            else -> Quando(listOf(lunedi..oggi), "di questa settimana")
        }
        "mese" -> when {
            scorso -> YearMonth.from(oggi).minusMonths(1).let { Quando(listOf(it.atDay(1)..it.atEndOfMonth()), "del mese scorso") }
            ultimo -> Quando(listOf(oggi.minusMonths(1)..oggi), "dell'ultimo mese")
            else -> Quando(listOf(oggi.withDayOfMonth(1)..oggi), "di questo mese")
        }
        else -> when {
            scorso -> LocalDate.of(oggi.year - 1, 1, 1).let { Quando(listOf(it..it.plusYears(1).minusDays(1)), "dell'anno scorso") }
            ultimo -> Quando(listOf(oggi.minusYears(1)..oggi), "dell'ultimo anno")
            else -> Quando(listOf(oggi.withDayOfYear(1)..oggi), "di quest'anno")
        }
    }
}

/** Se oggi è sabato, «sabato» è oggi e anche quello prima: chi lo dice può volere l'uno o l'altro, e oggi viene per primo. */
private fun giornoDellaSettimana(quale: Int, scorso: Boolean, oggi: LocalDate): Quando {
    val detto = "di ${SETTIMANA_DETTA[quale]}"
    if (oggi.dayOfWeek.ordinal != quale) return Quando(ultimo(quale, oggi), detto)
    val prima = oggi.minusDays(7)
    return if (scorso) Quando(prima, "$detto scors${if (quale == 6) "a" else "o"}") else Quando(listOf(oggi..oggi, prima..prima), detto)
}

private fun ultimo(quale: Int, oggi: LocalDate): LocalDate = oggi.minusDays(((oggi.dayOfWeek.ordinal - quale + 7) % 7).toLong())

/** Senza l'anno è l'ultimo già passato: a gennaio «12 ottobre» è dell'anno prima. */
private fun giornoDi(giorno: Int, mese: Int, anno: Int?, oggi: LocalDate): LocalDate? {
    fun di(anno: Int) = runCatching { LocalDate.of(anno, mese, giorno) }.getOrNull()
    return di(anno ?: oggi.year)?.let { if (anno == null && it > oggi) di(oggi.year - 1) else it }
}

private fun inFrase(giorno: LocalDate, oggi: LocalDate) =
    "${if (giorno.dayOfMonth == 1) "1º" else giorno.dayOfMonth} ${MESI[giorno.monthValue - 1]}" + if (giorno.year == oggi.year) "" else " ${giorno.year}"

/** Come si legge sotto il nome: «ieri», «sabato», «12 ottobre», «3 marzo 2025». Ignota, un trattino. */
internal fun giornoInParole(giorno: LocalDate?, oggi: LocalDate): String = when {
    giorno == null -> "–"
    giorno == oggi -> "oggi"
    giorno == oggi.minusDays(1) -> "ieri"
    giorno < oggi && giorno > oggi.minusDays(7) -> SETTIMANA_DETTA[giorno.dayOfWeek.ordinal]
    else -> inFrase(giorno, oggi)
}
