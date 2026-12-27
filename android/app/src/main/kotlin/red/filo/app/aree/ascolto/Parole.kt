package red.filo.app.aree.ascolto

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.archivio.RigaTempo

// Come si dicono le cose dell'ascolto. Ciò che non si sa è un trattino.

const val NON_SI_SA = "–"
private val ORA = DateTimeFormatter.ofPattern("H:mm")
private val GIORNO = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.ITALIAN)
private val GIORNO_CORTO = DateTimeFormatter.ofPattern("d MMMM", Locale.ITALIAN)

fun Long.giorno(): LocalDate = Instant.ofEpochMilli(this).atZone(ZoneId.systemDefault()).toLocalDate()
fun LocalDate.inizio(): Long = atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
fun ora(quando: Long): String = ORA.format(Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault()))
fun giornoInParole(giorno: LocalDate): String = GIORNO.format(giorno).replaceFirstChar { it.uppercase() }

fun durata(millis: Long): String {
    val secondi = millis / 1000
    return when {
        secondi < 60 -> "$secondi s"
        secondi < 3600 -> "${secondi / 60} min"
        secondi < 86_400 -> if (secondi % 3600 < 60) "${secondi / 3600} h" else "${secondi / 3600} h ${secondi % 3600 / 60} min"
        else -> (secondi / 86_400).let { if (it == 1L) "1 giorno" else "$it giorni" }
    }
}

/** Chi c'è dall'altra parte: la chat, chi scrive, o l'app. */
val RigaNotifica.chi: String get() = conversazione?.ifBlank { null } ?: mittente?.ifBlank { null } ?: nomeDellApp
val RigaNotifica.nomeDellApp: String get() = app ?: pacchetto
val RigaNotifica.daUnaPersona: Boolean get() = riservata == null && (conversazione != null || mittente != null)

fun coperta(quale: Riservata, quando: Long): String {
    val di = when (quale) {
        Riservata.BANCA -> "della banca"
        Riservata.PAGAMENTI -> "di un pagamento"
        Riservata.SALUTE -> "sulla salute"
    }
    return "Notifica $di, ore ${ora(quando)}"
}

/** Com'è finita, detta sulla riga. Vuoto se è ancora nella tendina o non si sa. */
fun RigaNotifica.comeFinita(): String? = when {
    apertaIl != null -> "aperta dopo ${durata((apertaIl - quando).coerceAtLeast(0))}"
    fine == Fine.TOLTA -> "tolta senza aprirla" + (toltaIl?.let { " dopo ${durata((it - quando).coerceAtLeast(0))}" } ?: "")
    fine == Fine.TOLTA_DALL_APP -> "tolta dall'app" + (toltaIl?.let { " dopo ${durata((it - quando).coerceAtLeast(0))}" } ?: "")
    else -> null
}

val Giudizio.parola: String
    get() = when (this) {
        Giudizio.DOVEVA_SUONARE -> "Doveva suonare"
        Giudizio.NON_DOVEVA_SUONARE -> "Non doveva suonare"
    }

private fun momento(quando: Long, altro: Long?): String {
    val lontani = altro != null && quando.giorno().toEpochDay().let { it - altro.giorno().toEpochDay() } !in -1..1
    return ora(quando) + if (lontani) " del ${GIORNO_CORTO.format(quando.giorno())}" else ""
}

fun RigaBuco.dalleAlle(): String ="dalle ${momento(da, a)}" + (a?.let { " alle ${momento(it, da)}" } ?: "")

fun RigaBuco.frase(): String = when {
    causa == Causa.SPENTO -> "Ascolto spento ${dalleAlle()}"
    a == null -> "Non vedo ${dalleAlle()}"
    // L'inizio è l'ultimo segno di vita: più preciso di così non si sa.
    causa == Causa.TELEFONO_SPENTO -> "Non ho visto circa ${dalleAlle()}"
    else -> "Non ho visto ${dalleAlle()}"
}

fun RigaBuco.perche(): String = when (causa) {
    Causa.SPENTO -> "L'ascolto era spento dalla pagina di Filo."
    Causa.PERMESSO -> "A Filo era stato tolto il permesso di leggere le notifiche."
    Causa.TELEFONO_SPENTO -> "Il telefono era spento o si stava riaccendendo."
    Causa.CHIUSO -> "Il telefono ha chiuso Filo mentre era in sottofondo."
    Causa.NON_SI_SA -> "Filo si è fermato, e non so perché."
} + if (causa == Causa.SPENTO) "" else " Quante notifiche sono arrivate intanto non si può sapere: quelle rimaste nella tendina le ho ritrovate."

private const val NOMI = 3

fun quanteNotifiche(quante: Int): String = when (quante) {
    0 -> "Nessuna notifica"
    1 -> "1 notifica"
    else -> "$quante notifiche"
}

/** La riga del giorno, chiusa. Mai un nome preso da una notifica coperta; prima chi l'utente ha aperto. */
fun titoloDelGiorno(righe: List<RigaNotifica>, buchi: List<RigaBuco>): String {
    val nomi = righe.asReversed().filter { it.riservata == null && !it.coperta }
        .sortedWith(compareByDescending<RigaNotifica> { it.apertaIl != null }.thenByDescending { it.daUnaPersona })
        .map { it.chi }.distinct().take(NOMI)
    val quante = quanteNotifiche(righe.size) + when {
        nomi.isEmpty() -> ""
        righe.size == 1 -> ": ${nomi.single()}"
        else -> ", fra cui ${nomi.joinToString()}"
    }
    val visti = buchi.filter { it.causa != Causa.SPENTO }
    return when (visti.size) {
        0 -> quante
        1 -> "$quante · ${visti.single().frase().replaceFirstChar { it.lowercase() }}"
        else -> "$quante · non ho visto per ${visti.size} volte"
    }
}

private const val BUCO_LUNGO = 2 * 3_600_000L

/** → la media, e su quanti giorni: solo quelli interi, senza ore in cui Filo non ha visto. Nullo finché non ce n'è uno. */
fun mediaAlGiorno(perGiorno: Map<String, Int>, buchi: List<RigaBuco>, primo: Long, adesso: Long): Pair<Int, Int>? {
    if (primo == 0L) return null
    val interi = generateSequence(primo.giorno().plusDays(1)) { it.plusDays(1) }.takeWhile { it < adesso.giorno() }.filter { g ->
        val (da, a) = g.inizio() to g.plusDays(1).inizio()
        buchi.sumOf { (minOf(it.a ?: adesso, a) - maxOf(it.da, da)).coerceAtLeast(0) } < BUCO_LUNGO
    }.toList()
    if (interi.isEmpty()) return null
    return interi.map { perGiorno[it.toString()] ?: 0 }.average().roundToInt() to interi.size
}

private fun millis(quanti: Long) = if (quanti < 1000) "$quanti ms" else String.format(Locale.ITALIAN, "%.1f s", quanti / 1000.0)

fun tempi(tutti: List<RigaTempo>, cosa: RigaTempo.Cosa): String = listOf(true to "acceso", false to "spento").joinToString("\n") { (acceso, nome) ->
    val t = tutti.find { it.cosa == cosa && it.schermoAcceso == acceso && it.quante > 0 }
    "$nome: " + if (t == null) NON_SI_SA else "${millis((t.somma.toDouble() / t.quante).roundToLong())} in media, al peggio ${millis(t.massimo)}, su ${t.quante}"
}
