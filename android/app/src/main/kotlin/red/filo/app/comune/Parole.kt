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
