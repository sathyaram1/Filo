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
    val scelto = intento.action == Intent.ACTION_PROCESS_TEXT
    val scritto = testo(if (scelto) Intent.EXTRA_PROCESS_TEXT else Intent.EXTRA_TEXT)
    // Più note insieme arrivano in un elenco, con lo stesso nome del testo solo.
    val scritti = listOfNotNull(scritto).ifEmpty {
        runCatching { intento.getCharSequenceArrayListExtra(Intent.EXTRA_TEXT) }.getOrNull().orEmpty().mapNotNull { nota: CharSequence? -> nota?.toString()?.takeIf(String::isNotBlank) }
    }
    val diTesto = intento.type.orEmpty().startsWith("text/")
    val file = runCatching {
        val uno = IntentCompat.getParcelableExtra(intento, Intent.EXTRA_STREAM, Uri::class.java)
        val molti = IntentCompat.getParcelableArrayListExtra(intento, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
        // Qualche app li mette solo negli appunti dell'intento. Accanto a un testo lì c'è la miniatura per il menu «Condividi».
        val negliAppunti = intento.clipData?.takeUnless { diTesto && scritti.isNotEmpty() }?.let { c -> List(c.itemCount) { c.getItemAt(it).uri } }.orEmpty()
        (listOfNotNull(uno) + molti).ifEmpty { negliAppunti.filterNotNull().filter { it.scheme == "content" } }.distinct()
    }.getOrDefault(emptyList())
    val titolo = (testo(Intent.EXTRA_SUBJECT) ?: testo(Intent.EXTRA_TITLE)).takeUnless { scelto }
    // Una nota può essere il solo titolo.
    val soloTitolo = titolo.takeIf { file.isEmpty() && diTesto }
    // Di un gruppo misto l'intento dice «*/*»: il tipo di ognuno lo sa chi lo dà.
    val detto = intento.type?.takeIf { '*' !in it }
    return Arrivo(
        // Il titolo di un elenco non è di nessuna delle sue note.
        scritti.map { testoOLink(it, titolo.takeIf { scritti.size == 1 }) }.ifEmpty { listOfNotNull(soloTitolo?.let { testoOLink(it) }) },
        file.map { uri -> uri to (runCatching { archivi.getType(uri) }.getOrNull() ?: detto) },
    )
}

/** Una pagina si condivide come un testo che è il suo indirizzo, a volte dopo il titolo. Di una nota il titolo è la prima riga. */
internal fun testoOLink(testo: String, titolo: String? = null): Allegato {
    val suo = titolo?.trim()?.replace(SPAZI, " ").orEmpty()
    val trovato = LINK.matchEntire(testo.trim())
        ?: return Allegato.Testo(if (suo.isEmpty() || testo.trim().replace(SPAZI, " ").startsWith(suo)) testo else "$suo\n$testo")
    val davanti = trovato.groupValues[1].trim().trim('"', '«', '»', ':', '-', '–', '|').trim().replace(SPAZI, " ")
    val tutto = if (suo in davanti) davanti else if (davanti in suo) suo else "$suo · $davanti"
    return Allegato.Link(trovato.groupValues[2], tutto.ifEmpty { null })
}

private val SPAZI = Regex("\\s+")

private val LINK = Regex("(.{0,200}?)(?<!\\S)(https?://\\S+)", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))

/**
 * Un'app può nominare un file di Filo, che Filo sa leggere e lei no: entrerebbe nella barra come se l'avesse dato lei. Con
 * `file://` nominerebbe qualunque file di Filo.
 */
internal fun siPuoPrendere(da: Uri, pacchetto: String) =
    da.scheme == ContentResolver.SCHEME_CONTENT && da.authority.orEmpty().substringAfterLast('@').let { it.isNotEmpty() && it != pacchetto && !it.startsWith("$pacchetto.") }
