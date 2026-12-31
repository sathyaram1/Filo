package red.filo.app.aree.riquadro

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Currency
import java.util.Locale
import kotlin.math.roundToInt
import org.json.JSONObject
import red.filo.app.comune.InCalendario
import red.filo.app.comune.alle
import red.filo.app.comune.inOre

/** Come si legge una parte: [testo] nella sua misura, e [sotto] ciò che lo spiega, più piccolo. [evento]: quello del calendario che il tocco apre. */
internal data class Detto(val testo: String, val sotto: String? = null, val evento: Long? = null)

/** Lo stato del telefono e delle fonti in un momento. [eventi] nullo: non ancora letti. [batteria] nulla: non si sa. */
internal data class Istante(
    val adesso: Long,
    val dati: Map<String, Dato> = emptyMap(),
    val eventi: List<InCalendario>? = null,
    val calendario: Boolean = true,
    val batteria: Int? = null,
    val inCarica: Boolean = false,
)

private const val NIENTE = "–"
internal const val GIORNI_GUARDATI = 30L
internal const val FAI_LEGGERE = "Tocca per far leggere il calendario"

private fun Long.qui(zona: ZoneId = ZoneId.systemDefault()): ZonedDateTime = Instant.ofEpochMilli(this).atZone(zona)
private fun forma(come: String) = DateTimeFormatter.ofPattern(come, Locale.ITALIAN)

/** Le parole di [cosa]: una per parte, e più d'una solo per gli impegni. I passi di una lista si leggono da sé. */
internal fun parole(cosa: Cosa, i: Istante): List<Detto> = when (cosa) {
    is Cosa.Ora -> listOf(Detto(i.adesso.qui(cosa.zona?.let(ZoneId::of) ?: ZoneId.systemDefault()).let { if (cosa.secondi) it.format(forma("H:mm:ss")) else it.inOre() }, cosa.citta))
    is Cosa.Data -> listOf(Detto(i.adesso.qui().format(forma(if (cosa.lunga) "EEEE d MMMM" else "EEE d MMM"))))
    is Cosa.Meteo -> listOf(meteo(cosa, i))
    is Cosa.Impegno -> impegni(cosa, i)
    Cosa.Batteria -> listOf(Detto(i.batteria?.let { "$it%" } ?: NIENTE, if (i.inCarica) "batteria, in carica" else "batteria"))
    is Cosa.Conto -> listOf(Detto(quantoManca(cosa.verso, i.adesso), cosa.nome.ifEmpty { null }))
    is Cosa.Quotazione -> listOf(quotazione(cosa, i))
    is Cosa.Testo -> listOf(Detto(cosa.testo))
    is Cosa.Passi -> emptyList()
}

private fun meteo(cosa: Cosa.Meteo, i: Istante): Detto {
    val dato = i.dati[Fonti.chiave(cosa)]
    val ore = dato?.corpo?.optJSONArray("ore")?.let { o -> List(o.length()) { n -> o.getJSONArray(n).let { Triple(it.getLong(0), it.getDouble(1), it.getString(2)) } } }.orEmpty()
    val oggi = i.adesso.qui().toLocalDate()
    val scelte = when (cosa.quando) {
        Cosa.Meteo.Quando.ADESSO -> listOfNotNull(ore.lastOrNull { it.first <= i.adesso } ?: ore.firstOrNull())
        // Il servizio dà solo il tempo che deve venire: di oggi le ore che restano.
        Cosa.Meteo.Quando.OGGI -> ore.filter { it.first.qui().toLocalDate() == oggi && it.first > i.adesso - 60 * Fonti.UN_MINUTO }.ifEmpty { ore.filter { it.first > i.adesso - 60 * Fonti.UN_MINUTO }.take(1) }
        Cosa.Meteo.Quando.DOMANI -> ore.filter { it.first.qui().toLocalDate() == oggi.plusDays(1) }
    }
    val eta = dato?.takeIf { it.corpo != null && Fonti.vecchio(cosa, it, i.adesso) }?.let { "delle ${diQuando(it.quando, i.adesso)}" }
    val nome = when (cosa.quando) { Cosa.Meteo.Quando.ADESSO -> cosa.citta; Cosa.Meteo.Quando.OGGI -> "${cosa.citta} oggi"; Cosa.Meteo.Quando.DOMANI -> "${cosa.citta} domani" }
    if (scelte.isEmpty()) return Detto("$NIENTE°", inFila(nome, if (dato != null && dato.falliti > 0) "il meteo non arriva" else null, eta))
    val gradi = scelte.map { it.second.roundToInt() }.let { g -> if (g.min() == g.max()) "${g.min()}°" else if (g.min() < 0) "da ${g.min()} a ${g.max()}°" else "${g.min()}–${g.max()}°" }
    return Detto(gradi, inFila(nome, cielo(scelte, cosa.quando == Cosa.Meteo.Quando.ADESSO), eta))
}

/** «sereno», e di una giornata anche «pioggia dalle 17:00». */
private fun cielo(ore: List<Triple<Long, Double, String>>, adesso: Boolean): String? {
    if (adesso) return cielo(ore.first().third)
    val bagnata = ore.firstOrNull { BAGNATI.any(it.third::contains) }
    if (bagnata != null) return "${cielo(bagnata.third)} dalle ${bagnata.first.qui().inOre()}"
    return ore.groupingBy { cielo(it.third) }.eachCount().maxByOrNull { it.value }?.key
}

private val BAGNATI = listOf("rain", "sleet", "snow", "thunder")

/** I nomi di MET Norway: «lightrainshowers_day». */
internal fun cielo(segno: String): String? = when {
    "thunder" in segno -> "temporale"
    "sleet" in segno -> "pioggia e neve"
    "snow" in segno -> if ("heavy" in segno) "neve forte" else if ("light" in segno) "neve leggera" else "neve"
    "rain" in segno -> if ("heavy" in segno) "pioggia forte" else if ("light" in segno) "pioggia leggera" else "pioggia"
    "fog" in segno -> "nebbia"
    segno.startsWith("clearsky") -> "sereno"
    segno.startsWith("fair") -> "quasi sereno"
    segno.startsWith("partlycloudy") -> "poco nuvoloso"
    segno.startsWith("cloudy") -> "nuvoloso"
    else -> null
}

private fun impegni(cosa: Cosa.Impegno, i: Istante): List<Detto> {
    if (!i.calendario) return listOf(Detto(FAI_LEGGERE))
    if (i.eventi == null) return listOf(Detto("…", " "))
    val oggi = i.adesso.qui().toLocalDate()
    val prossimi = i.eventi.filter { if (it.tuttoIlGiorno) it.fine > i.adesso else it.inizio > i.adesso - APPENA_INIZIATO }
        // Di chi dura tutto il giorno e di chi ha un'ora, oggi viene prima quello con l'ora.
        .sortedWith(compareBy({ maxOf(it.inizio.qui().toLocalDate(), oggi) }, { it.tuttoIlGiorno }, { it.inizio })).take(cosa.quanti)
    if (prossimi.isEmpty()) return listOf(Detto("Nessun impegno", "nei prossimi $GIORNI_GUARDATI giorni"))
    return prossimi.map { e ->
        val inizio = e.inizio.qui()
        val giorno = quale(maxOf(inizio.toLocalDate(), oggi), oggi)
        Detto(e.titolo, inFila(if (e.tuttoIlGiorno) giorno else "$giorno ${alle(inizio.toLocalTime())}", e.luogo), e.id)
    }
}

private const val APPENA_INIZIATO = 10 * 60_000L

private fun quale(giorno: LocalDate, oggi: LocalDate) = when (giorno) {
    oggi -> "oggi"
    oggi.plusDays(1) -> "domani"
    else -> giorno.format(forma(if (giorno < oggi.plusDays(7)) "EEEE" else "EEEE d MMMM"))
}

internal fun quantoManca(verso: String, adesso: Long): String {
    val ora = adesso.qui().toLocalDateTime()
    val meta = giorno(verso)?.atStartOfDay() ?: momento(verso) ?: return NIENTE
    val giorni = ChronoUnit.DAYS.between(ora.toLocalDate(), meta.toLocalDate())
    val soloGiorno = giorno(verso) != null
    return when {
        giorni < 0 -> if (giorni == -1L) "ieri" else "${-giorni} giorni fa"
        soloGiorno -> when (giorni) { 0L -> "oggi"; 1L -> "domani"; else -> "$giorni giorni" }
        giorni >= 2 -> "$giorni giorni"
        else -> {
            // Per difetto all'inizio di un minuto direbbe un minuto in meno di quelli che si contano.
            val minuti = (ChronoUnit.SECONDS.between(ora, meta) + 59) / 60
            if (minuti <= 0) "adesso" else listOfNotNull((minuti / 60).takeIf { it > 0 }?.let { "$it h" }, (minuti % 60).takeIf { it > 0 }?.let { "$it min" }).joinToString(" ")
        }
    }
}

private val SEGNI = mapOf("EUR" to "€", "USD" to "$", "GBP" to "£", "JPY" to "¥")
private val NOMI_DELLE_CRIPTO = mapOf("BTC" to "Bitcoin", "ETH" to "Ethereum", "SOL" to "Solana", "DOGE" to "Dogecoin", "LTC" to "Litecoin")

private fun quotazione(cosa: Cosa.Quotazione, i: Istante): Detto {
    val dato = i.dati[Fonti.chiave(cosa)]
    val nome = "1 " + (NOMI_DELLE_CRIPTO[cosa.di] ?: runCatching { Currency.getInstance(cosa.di).getDisplayName(Locale.ITALIAN).lowercase() }.getOrDefault(cosa.di).takeIf { cosa.di !in CRIPTO } ?: cosa.di)
    val segno = SEGNI[cosa.valuta] ?: cosa.valuta
    val corpo: JSONObject = dato?.corpo ?: return Detto("$NIENTE\u00A0$segno", inFila(nome, if (dato != null && dato.falliti > 0) "la quotazione non arriva" else null))
    val valore = corpo.getDouble("valore")
    val scritto = String.format(Locale.ITALY, if (valore >= 1_000) "%,.0f" else if (valore >= 10) "%,.2f" else "%,.4f", valore)
    val oggi = i.adesso.qui().toLocalDate()
    val del = giorno(corpo.optString("giorno"))
    val eta = when {
        del != null -> if (del == oggi) null else "del ${del.format(forma("d MMMM"))}"
        Fonti.vecchio(cosa, dato, i.adesso) -> "delle ${diQuando(dato.quando, i.adesso)}"
        else -> null
    }
    return Detto("$scritto\u00A0$segno", inFila(nome, eta))
}

/** «14:10», «14:10 di ieri», «14:10 del 28 dicembre». */
private fun diQuando(quando: Long, adesso: Long): String {
    val (ora, oggi) = quando.qui() to adesso.qui().toLocalDate()
    return ora.inOre() + when (ora.toLocalDate()) { oggi -> ""; oggi.minusDays(1) -> " di ieri"; else -> " del ${ora.format(forma("d MMMM"))}" }
}

private fun inFila(vararg cose: String?) = cose.filterNotNull().joinToString(", ").ifEmpty { null }
