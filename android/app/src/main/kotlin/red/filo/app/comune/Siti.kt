package red.filo.app.comune

import android.text.SpannableString
import android.text.style.URLSpan
import android.text.util.Linkify

/** Se un sito può finire così lo sa Android, col suo elenco: «menu.ristorante.fr» è un sito, la matricola «SN.1234.AB» no. */
fun finisceComeUnSito(fine: String): Boolean {
    val prova = SpannableString("sito.${fine.lowercase()}")
    Linkify.addLinks(prova, Linkify.WEB_URLS)
    return prova.getSpans(0, prova.length, URLSpan::class.java).any { prova.getSpanEnd(it) == prova.length }
}
