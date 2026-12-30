package red.filo.app.aree.browser

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient.FileChooserParams
import androidx.core.content.FileProvider
import java.io.File
import java.util.UUID
import kotlinx.coroutines.launch
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** «Allega» su un sito: la scelta è quella del telefono, con la fotocamera accanto se il sito vuole una foto. */
internal class AllegatiAlSito(private val pagine: Pagine) {
    /** Chi apre una finestra e ne aspetta la risposta: la schermata della pagina, finché è davanti. */
    var lancia: ((Intent) -> Unit)? = null

    private var risposta: ValueCallback<Array<Uri>>? = null
    private var foto: File? = null

    /** Si sta scegliendo un file: chi è uscito da Filo sta per tornare. */
    val aspetta get() = risposta != null

    fun chiedi(cosa: FileChooserParams, a: ValueCallback<Array<Uri>>) {
        rispondi(null)
        risposta = a
        pagine.ambito.launch {
            val tipi = cosa.acceptTypes.orEmpty().flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
            val vuoleFoto = tipi.isEmpty() || tipi.any { it.startsWith("image/") || it in FOTO }
            // La fotocamera si offre solo col suo permesso: si chiede la prima volta che un sito vuole una foto, o quando vuole proprio quella.
            val permessi = pagine.servizi.permessi
            val stato = permessi.stato(Permesso.FOTOCAMERA)
            val fotocamera = vuoleFoto && (stato == StatoPermesso.DATO || (tipi.isNotEmpty() && stato == StatoPermesso.MAI_CHIESTO || cosa.isCaptureEnabled) && permessi.chiedi(Permesso.FOTOCAMERA) == StatoPermesso.DATO)
            val scatta = if (fotocamera) scatto() else null
            val file = cosa.createIntent().addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, cosa.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            val finestra = if (scatta != null && cosa.isCaptureEnabled) scatta
            else Intent.createChooser(file, null).apply { if (scatta != null) putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(scatta)) }
            val si = lancia ?: return@launch rispondi(null)
            runCatching { si(finestra) }.onFailure { rispondi(null) }
        }
    }

    private fun scatto(): Intent {
        val file = File(pagine.contesto.filesDir, "allegati/${UUID.randomUUID()}.jpg").also { it.parentFile?.mkdirs(); foto = it }
        val dove = FileProvider.getUriForFile(pagine.contesto, "${pagine.contesto.packageName}.argomenti", file)
        return Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, dove).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    /** Chi rinuncia risponde lo stesso: senza, il sito resterebbe con «Allega» morto. */
    fun arrivati(esito: Int, dati: Intent?) {
        if (esito != Activity.RESULT_OK) return rispondi(null)
        val scelti = dati?.clipData?.let { c -> List(c.itemCount) { c.getItemAt(it).uri } }.orEmpty() + listOfNotNull(dati?.data)
        val buoni = scelti.filterNotNull().distinct().filter { siPuoPrendere(it, pagine.contesto.packageName) }
        val scattata = foto?.takeIf { it.length() > 0 }?.let { FileProvider.getUriForFile(pagine.contesto, "${pagine.contesto.packageName}.argomenti", it) }
        rispondi(buoni.ifEmpty { listOfNotNull(scattata) }.toTypedArray().takeIf { it.isNotEmpty() })
    }

    /** L'app che ha risposto può essere una qualunque: un indirizzo che punta ai dati di Filo li manderebbe al sito. */
    private fun siPuo(uri: Uri): Boolean = uri.scheme == "content" && uri.authority?.substringAfter('@')?.startsWith(pagine.contesto.packageName) == false

    private fun rispondi(cosa: Array<Uri>?) {
        risposta?.onReceiveValue(cosa)
        risposta = null
        foto = null
    }

    private companion object {
        val FOTO = setOf(".jpg", ".jpeg", ".png", ".webp", ".heic", "*/*")
    }
}
