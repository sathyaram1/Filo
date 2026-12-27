package red.filo.app.aree.azioni

import java.text.Normalizer
import kotlin.math.abs
import kotlin.math.min

private val SEGNI = Regex("""\p{M}+""")
internal fun senzaAccenti(testo: String): String = Normalizer.normalize(testo.lowercase(), Normalizer.Form.NFD).replace(SEGNI, "")

internal fun String.maiuscola() = replaceFirstChar(Char::uppercase)

private val NON_LETTERE = Regex("""[^\p{L}\p{N}]+""")

/** Un nome ridotto a ciò che conta per confrontarlo: minuscole senza accenti e segni, uno spazio fra le parole. */
internal fun chiave(nome: String): String = senzaAccenti(nome).replace(NON_LETTERE, " ").trim()

/** Un errore di battitura: una lettera in più, in meno, sbagliata, o due vicine scambiate. */
internal fun unaLetteraDiDifferenza(a: String, b: String): Boolean {
    if (a == b || abs(a.length - b.length) > 1) return false
    val i = a.indices.find { it >= b.length || a[it] != b[it] } ?: return true
    if (a.length != b.length) return if (a.length > b.length) a.substring(i + 1) == b.substring(i) else a.substring(i) == b.substring(i + 1)
    if (a.substring(i + 1) == b.substring(i + 1)) return true
    return i + 1 < min(a.length, b.length) && a[i] == b[i + 1] && a[i + 1] == b[i] && a.substring(i + 2) == b.substring(i + 2)
}

/**
 * [scritta] è [giusta] con un errore di battitura. In italiano cambiare l'ultima lettera, o la prima, fa spesso un'altra
 * parola («spegne», «veglia»): quello non è un errore.
 */
internal fun storpiata(scritta: String, giusta: String): Boolean =
    scritta.length >= 4 && giusta.length >= 5 && scritta[0] == giusta[0] && unaLetteraDiDifferenza(scritta, giusta) &&
        !(scritta.length == giusta.length && scritta.dropLast(1) == giusta.dropLast(1))
