package red.filo.app.comune

import java.text.Normalizer
import java.util.Locale
import kotlin.math.roundToInt

// Come si confrontano le parole scritte dall'utente coi nomi delle cose, e come si dicono i numeri: uguale in ogni area.

private val SEGNI = Regex("\\p{M}+")
private val NON_LETTERE = Regex("[^\\p{L}\\p{N}]+")

/** Minuscolo, senza accenti e segni, con uno spazio fra le parole. Un nome di soli simboli resta com'è: si cerca così. */
fun normalizza(testo: String): String {
    val senzaAccenti = SEGNI.replace(Normalizer.normalize(testo, Normalizer.Form.NFKD), "").lowercase(Locale.ROOT).replace("ß", "ss")
    return NON_LETTERE.replace(senzaAccenti, " ").trim().ifEmpty { testo.trim() }
}

/** Cominciano una domanda: la stessa frase va capita uguale nella casa e sopra una pagina, anche senza rete. */
val PAROLE_DI_DOMANDA = setOf("che", "chi", "come", "cosa", "cos", "quando", "quanto", "quanta", "quanti", "quante", "dove", "perche", "qual", "quale", "quali")

/** Quanti errori si perdonano: con tre lettere una correzione trova quasi tutto, e chi cerca ne deve tener conto. */
fun erroriAmmessi(lettere: Int): Int = when {
    lettere < 3 -> 0
    lettere < 6 -> 1
    lettere < 10 -> 2
    else -> 3
}

/**
 * Quanti errori fra [cercata] e l'inizio di [parola] che le somiglia di più: una lettera saltata, in più, sbagliata o
 * scambiata con la vicina vale uno. Oltre [massimo], -1.
 */
fun erroriAllInizio(cercata: String, parola: String, massimo: Int): Int {
    if (massimo < 0 || parola.length < cercata.length - massimo) return -1
    // Su parole corte la prima lettera deve reggere, giusta o scambiata con la seconda: se no ogni parola somiglia a tutte.
    val scambiate = cercata.length > 1 && parola.length > 1 && parola[0] == cercata[1] && parola[1] == cercata[0]
    if (cercata.length < 5 && parola[0] != cercata[0] && !scambiate) return -1
    val fino = minOf(parola.length, cercata.length + massimo)
    var dueFa = IntArray(fino + 1)
    var prima = IntArray(fino + 1) { it }
    for (i in 1..cercata.length) {
        val riga = IntArray(fino + 1)
        riga[0] = i
        var minimo = i
        for (j in 1..fino) {
            var costo = minOf(prima[j] + 1, riga[j - 1] + 1, prima[j - 1] + if (cercata[i - 1] == parola[j - 1]) 0 else 1)
            if (i > 1 && j > 1 && cercata[i - 1] == parola[j - 2] && cercata[i - 2] == parola[j - 1]) costo = minOf(costo, dueFa[j - 2] + 1)
            riga[j] = costo
            minimo = minOf(minimo, costo)
        }
        if (minimo > massimo) return -1
        dueFa = prima
        prima = riga
    }
    return prima.min().takeIf { it <= massimo } ?: -1
}

fun pesoInFrase(byte: Long): String = when {
    byte < 1_000 -> if (byte == 1L) "1 byte" else "$byte byte"
    byte < 1_000_000 -> "${(byte / 1_000.0).roundToInt()} kB"
    byte < 1_000_000_000 -> String.format(Locale.ITALY, "%.1f MB", byte / 1e6).replace(",0 ", " ")
    else -> String.format(Locale.ITALY, "%.1f GB", byte / 1e9).replace(",0 ", " ")
}

private val PAROLA= Regex("""[\p{L}\p{N}]+""")
private val PAROLA_COI_SEGNI = Regex("""[\p{L}\p{N}][\p{L}\p{N}\p{M}]*""")

/** Minuscolo e senza accenti, un carattere per ognuno: un posto trovato qui è lo stesso nel testo di partenza. */
fun piano(testo: String): String = buildString(testo.length) {
    for (c in testo) append((if (c < '\u0080') c else senzaAccento(c)).lowercaseChar())
}

/** Solo gli accenti si tolgono: una sillaba coreana si scompone in lettere, e la prima da sola sarebbe un'altra parola. */
private fun senzaAccento(c: Char): Char {
    val scomposto = Normalizer.normalize(c.toString(), Normalizer.Form.NFD)
    return if (scomposto.drop(1).all { it.category == CharCategory.NON_SPACING_MARK }) scomposto.first() else c
}

/** Dove cominciano e finiscono le parole di [testo] che iniziano come una di [cercate]. */
fun trovate(testo: String, cercate: List<String>): List<IntRange> =
    PAROLA.findAll(piano(testo)).mapNotNull { m -> cercate.filter { m.value.startsWith(it) }.maxOfOrNull { it.length }?.let { m.range.first until m.range.first + it } }.toList()

/** Le parole di una frase cercata, come le confronta [trovate]. */
fun paroleDi(frase: String): List<String> = PAROLA.findAll(piano(Normalizer.normalize(frase, Normalizer.Form.NFC))).map { it.value }.distinct().toList()

/**
 * Le parole di una frase con gli accenti che hanno, per un indice di SQLite: quali togliere lo decide lui, con la stessa
 * regola con cui li ha tolti dal testo. Minuscole e senza altri segni: nessuna gli arriva come un comando.
 */
fun parolePerLIndice(frase: String): List<String> = PAROLA_COI_SEGNI.findAll(frase).map { it.value.lowercase() }.distinct().toList()
