package red.filo.app.aree.condividere

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import androidx.core.content.IntentCompat
import red.filo.app.comune.contratti.Allegato

/** Ciò che c'è in un «Condividi», o nel testo selezionato di un'altra app. */
internal data class Arrivo(val pronti: List<Allegato>, val file: List<Pair<Uri, String?>>)

/** L'intento lo ha scritto un'altra app, e può contenere qualunque cosa: ciò che non si legge vale come se non ci fosse. */
internal fun leggiArrivo(intento: Intent, archivi: ContentResolver): Arrivo {
    fun testo(nome: String) = runCatching { intento.getCharSequenceExtra(nome)?.toString() }.getOrNull()?.takeIf { it.isNotBlank() }
    val file = runCatching {
        val uno = IntentCompat.getParcelableExtra(intento, Intent.EXTRA_STREAM, Uri::class.java)
        val molti = IntentCompat.getParcelableArrayListExtra(intento, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
        // Qualche app li mette solo qui, dove Android tiene il permesso di leggerli.
        val negliAppunti = intento.clipData?.let { c -> List(c.itemCount) { c.getItemAt(it).uri } }.orEmpty()
        (listOfNotNull(uno) + molti).ifEmpty { negliAppunti.filterNotNull().filter { it.scheme == "content" } }.distinct()
    }.getOrDefault(emptyList())
    val scritto = testo(if (intento.action == Intent.ACTION_PROCESS_TEXT) Intent.EXTRA_PROCESS_TEXT else Intent.EXTRA_TEXT)
    val titolo = testo(Intent.EXTRA_SUBJECT) ?: testo(Intent.EXTRA_TITLE)
    // Di un gruppo misto l'intento dice «*/*»: il tipo di ognuno lo sa chi lo dà.
    val detto = intento.type?.takeIf { '*' !in it }
    return Arrivo(
        listOfNotNull(scritto?.let { testoOLink(it, titolo.takeIf { intento.action != Intent.ACTION_PROCESS_TEXT }) }),
        file.map { uri -> uri to (runCatching { archivi.getType(uri) }.getOrNull() ?: detto) },
    )
}

/** Una pagina si condivide come un testo che è il suo indirizzo, a volte dopo il titolo. */
internal fun testoOLink(testo: String, titolo: String? = null): Allegato {
    val trovato = LINK.matchEntire(testo.trim()) ?: return Allegato.Testo(testo)
    val davanti = trovato.groupValues[1].trim().trim('"', '«', '»', ':', '-', '–', '|').trim()
    return Allegato.Link(trovato.groupValues[2], davanti.ifEmpty { titolo?.trim() }?.replace(Regex("\\s+"), " "))
}

private val LINK = Regex("(.{0,200}?)(?<!\\S)(https?://\\S+)", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))

/**
 * Un'app può nominare un file di Filo, che Filo sa leggere e lei no: entrerebbe nella barra come se l'avesse dato lei. Con
 * `file://` nominerebbe qualunque file di Filo.
 */
internal fun siPuoPrendere(da: Uri, pacchetto: String) =
    da.scheme == ContentResolver.SCHEME_CONTENT && da.authority.orEmpty().substringAfterLast('@').let { it.isNotEmpty() && it != pacchetto && !it.startsWith("$pacchetto.") }
