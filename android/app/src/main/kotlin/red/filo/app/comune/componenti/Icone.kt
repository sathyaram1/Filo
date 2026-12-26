package red.filo.app.comune.componenti

import android.content.ComponentName
import android.content.Context
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalContext
import androidx.core.graphics.drawable.toBitmap
import androidx.core.net.toUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import red.filo.app.comune.contratti.Icona

/** Le immagini delle [Icona], lette una volta e fuori dal filo che disegna. */
object Icone {
    private const val LATO = 160

    // 160 × 160 × 4 byte sono 100 kB l'una: trecento app stanno in 30 MB.
    private val pronte = LruCache<Icona, ImageBitmap>(300)

    /** Nullo finché non è pronta, o se l'app non c'è più. */
    @Composable
    fun immagine(icona: Icona?): Painter? {
        val contesto = LocalContext.current
        // Senza `key`, una riga riusata mostrerebbe l'icona di prima finché la sua non arriva.
        val immagine by key(icona) {
            produceState(icona?.let(pronte::get), icona) {
                value = icona?.let { pronte[it] ?: withContext(Dispatchers.IO) { leggi(contesto, it) }?.also { letta -> pronte.put(icona, letta) } }
            }
        }
        return immagine?.let(::BitmapPainter)
    }

    /** L'app è stata aggiornata: la sua icona può essere un'altra. */
    fun dimentica(pacchetto: String) = pronte.snapshot().keys.filter { it is Icona.App && it.pacchetto == pacchetto }.forEach(pronte::remove)

    private fun leggi(contesto: Context, icona: Icona): ImageBitmap? = runCatching {
        when (icona) {
            is Icona.App -> contesto.packageManager.run {
                icona.attivita?.let { getActivityIcon(ComponentName(icona.pacchetto, it)) } ?: getApplicationIcon(icona.pacchetto)
            }.toBitmap(LATO, LATO)
            is Icona.Immagine -> rimpicciolita(contesto, icona.indirizzo)
        }?.asImageBitmap()
    }.getOrNull()

    private fun rimpicciolita(contesto: Context, indirizzo: String) = contesto.contentResolver.run {
        val misure = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        openInputStream(indirizzo.toUri())?.use { BitmapFactory.decodeStream(it, null, misure) }
        val scelta = BitmapFactory.Options().apply { inSampleSize = (minOf(misure.outWidth, misure.outHeight) / LATO).coerceAtLeast(1) }
        openInputStream(indirizzo.toUri())?.use { BitmapFactory.decodeStream(it, null, scelta) }
    }
}
