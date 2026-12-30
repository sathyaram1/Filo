package red.filo.app.comune.componenti

import android.content.ComponentName
import android.content.Context
import android.content.pm.LauncherApps
import android.graphics.BitmapFactory
import android.os.UserManager
import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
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

    /** Cresce quando un'icona già disegnata va riletta. */
    private var letture by mutableIntStateOf(0)

    /** Nullo finché non è pronta, o se l'app non c'è più. [spenta]: grigia, per un'app che c'è ma adesso non si apre. */
    @Composable
    fun immagine(icona: Icona?, spenta: Boolean = false): Painter? {
        val contesto = LocalContext.current
        // Senza `key`, una riga riusata mostrerebbe l'icona di prima finché la sua non arriva.
        val immagine by key(icona, letture) {
            produceState(icona?.let(pronte::get), icona) {
                value = icona?.let { pronte[it] ?: withContext(Dispatchers.IO) { leggi(contesto, it) }?.also { letta -> pronte.put(icona, letta) } }
            }
        }
        return immagine?.let { if (spenta) Grigia(it) else BitmapPainter(it) }
    }

    /** Le legge prima che si vedano. Chi chiama non sta sul filo che disegna. */
    fun prepara(contesto: Context, icone: List<Icona>) = icone.forEach { icona ->
        if (pronte[icona] == null) leggi(contesto, icona)?.let { pronte.put(icona, it) }
    }

    /** L'app è stata aggiornata: la sua icona può essere un'altra. */
    fun dimentica(pacchetto: String) {
        pronte.snapshot().keys.filter { it is Icona.App && it.pacchetto == pacchetto }.forEach(pronte::remove)
        letture++
    }

    private fun leggi(contesto: Context, icona: Icona): ImageBitmap? = runCatching {
        when (icona) {
            is Icona.App -> if (icona.profilo != null) diProfilo(contesto, icona, icona.profilo) else contesto.packageManager.run {
                icona.attivita?.let { getActivityIcon(ComponentName(icona.pacchetto, it)) } ?: getApplicationIcon(icona.pacchetto)
            }.toBitmap(LATO, LATO)
            is Icona.Immagine -> rimpicciolita(contesto, icona.indirizzo)
        }?.asImageBitmap()
    }.getOrNull()

    /** Col segno che Android mette sulle app di lavoro. */
    private fun diProfilo(contesto: Context, icona: Icona.App, profilo: Long) = contesto.getSystemService(UserManager::class.java).getUserForSerialNumber(profilo)?.let { utente ->
        contesto.getSystemService(LauncherApps::class.java).getActivityList(icona.pacchetto, utente)
            .let { tutte -> tutte.find { it.name == icona.attivita } ?: tutte.firstOrNull() }?.getBadgedIcon(0)?.toBitmap(LATO, LATO)
    }

    private fun rimpicciolita(contesto: Context, indirizzo: String) = contesto.contentResolver.run {
        val misure = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        openInputStream(indirizzo.toUri())?.use { BitmapFactory.decodeStream(it, null, misure) }
        val scelta = BitmapFactory.Options().apply { inSampleSize = (minOf(misure.outWidth, misure.outHeight) / LATO).coerceAtLeast(1) }
        openInputStream(indirizzo.toUri())?.use { BitmapFactory.decodeStream(it, null, scelta) }
    }

    private class Grigia(private val immagine: ImageBitmap) : Painter() {
        private val vera = BitmapPainter(immagine)
        override val intrinsicSize get() = vera.intrinsicSize
        override fun DrawScope.onDraw() = with(vera) { draw(size, alpha = 0.5f, colorFilter = SENZA_COLORE) }
    }

    private val SENZA_COLORE = ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) })
}
