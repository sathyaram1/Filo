package red.filo.app.aree.file

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.provider.MediaStore
import android.util.LruCache
import android.util.Size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import red.filo.app.comune.componenti.ATratto
import red.filo.app.comune.componenti.Tema

/** I segni dei tipi, su una griglia di 24: ci sono finché l'anteprima non arriva, e dove non ce n'è una. */
internal enum class SegnoDiFile(val disegna: Path.() -> Unit) {
    FOTO({
        moveTo(3.5f, 5f); lineTo(20.5f, 5f); lineTo(20.5f, 19f); lineTo(3.5f, 19f); close()
        moveTo(3.5f, 16f); lineTo(9f, 10.5f); lineTo(14f, 15.5f); lineTo(16.5f, 13f); lineTo(20.5f, 17f)
    }),
    VIDEO({
        moveTo(3.5f, 5f); lineTo(20.5f, 5f); lineTo(20.5f, 19f); lineTo(3.5f, 19f); close()
        moveTo(10f, 9f); lineTo(15f, 12f); lineTo(10f, 15f); close()
    }),
    AUDIO({
        for ((x, alto) in listOf(5f to 2.5f, 9.5f to 6.5f, 14.5f to 4f, 19f to 7.5f)) { moveTo(x, 12f - alto); lineTo(x, 12f + alto) }
    }),
    FOGLIO({
        moveTo(6f, 3.5f); lineTo(14f, 3.5f); lineTo(18.5f, 8f); lineTo(18.5f, 20.5f); lineTo(6f, 20.5f); close()
        moveTo(9f, 12f); lineTo(15.5f, 12f)
        moveTo(9f, 16f); lineTo(15.5f, 16f)
    }),
    SCATOLA({
        moveTo(4f, 8f); lineTo(12f, 3.5f); lineTo(20f, 8f); lineTo(20f, 16.5f); lineTo(12f, 21f); lineTo(4f, 16.5f); close()
        moveTo(4f, 8f); lineTo(12f, 12.5f); lineTo(20f, 8f)
        moveTo(12f, 12.5f); lineTo(12f, 21f)
    }),
}

internal val Genere.segno
    get() = when (this) {
        Genere.FOTO -> SegnoDiFile.FOTO
        Genere.VIDEO -> SegnoDiFile.VIDEO
        Genere.AUDIO -> SegnoDiFile.AUDIO
        Genere.PDF, Genere.DOCUMENTO -> SegnoDiFile.FOGLIO
        Genere.ALTRO -> SegnoDiFile.SCATOLA
    }

@Composable
internal fun segno(quale: SegnoDiFile): Painter {
    val colore = Tema.accento
    return remember(quale, colore) { ATratto(Path().apply(quale.disegna), colore) }
}

/** Le anteprime, solo in memoria: spenta la ricerca nei file non ne resta nessuna. */
internal object Miniature {
    private const val LATO = 128

    // 128 × 128 × 4 byte sono 65 kB l'una: in tutto dieci mega.
    private val pronte = LruCache<String, ImageBitmap>(150)

    @Composable
    fun di(file: FileNoto): Painter {
        val contesto = LocalContext.current
        val chiave = "${file.chiave}-${file.modificato}"
        val immagine by key(chiave) {
            produceState(pronte[chiave]) { value = value ?: withContext(Dispatchers.IO) { leggi(contesto, file) }?.also { pronte.put(chiave, it) } }
        }
        return immagine?.let { remember(it) { Quadrata(it) } } ?: segno(file.genere.segno)
    }

    fun svuota() = pronte.evictAll()

    /** Un file rovinato o con la password non ha anteprima: resta il segno. */
    private fun leggi(contesto: Context, file: FileNoto): ImageBitmap? = runCatching {
        when (file.genere) {
            Genere.FOTO, Genere.VIDEO -> anteprima(contesto, file)
            Genere.PDF -> primaPagina(contesto, file)
            else -> null
        }?.let(::quadrata)?.asImageBitmap()
    }.getOrNull()

    @Suppress("DEPRECATION")
    private fun anteprima(contesto: Context, file: FileNoto): Bitmap? = when {
        Build.VERSION.SDK_INT >= 29 -> contesto.contentResolver.loadThumbnail(file.indirizzo, Size(LATO * 2, LATO * 2), null)
        file.genere == Genere.FOTO -> MediaStore.Images.Thumbnails.getThumbnail(contesto.contentResolver, file.id, MediaStore.Images.Thumbnails.MINI_KIND, null)
        else -> MediaStore.Video.Thumbnails.getThumbnail(contesto.contentResolver, file.id, MediaStore.Video.Thumbnails.MINI_KIND, null)
    }

    private fun primaPagina(contesto: Context, file: FileNoto): Bitmap? = contesto.contentResolver.openFileDescriptor(file.indirizzo, "r")?.use { aperto ->
        PdfRenderer(aperto).use { pdf ->
            pdf.openPage(0).use { pagina ->
                val scala = LATO * 1.4f / pagina.width
                Bitmap.createBitmap(LATO, LATO, Bitmap.Config.ARGB_8888).also { foglio ->
                    foglio.eraseColor(Color.WHITE)
                    // Il margine è bianco e non dice niente: si guarda dove cominciano le parole.
                    pagina.render(foglio, null, Matrix().apply { setScale(scala, scala); postTranslate(-LATO * 0.1f, -LATO * 0.06f) }, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                }
            }
        }
    }

    private fun quadrata(foto: Bitmap): Bitmap {
        if (foto.width == LATO && foto.height == LATO) return foto
        val lato = minOf(foto.width, foto.height)
        val dove = android.graphics.Rect((foto.width - lato) / 2, (foto.height - lato) / 2, (foto.width + lato) / 2, (foto.height + lato) / 2)
        val morbida = if (foto.config == Bitmap.Config.HARDWARE) foto.copy(Bitmap.Config.ARGB_8888, false) else foto
        return Bitmap.createBitmap(LATO, LATO, Bitmap.Config.ARGB_8888).also {
            Canvas(it).drawBitmap(morbida, dove, android.graphics.Rect(0, 0, LATO, LATO), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
        }
    }

    private class Quadrata(immagine: ImageBitmap) : Painter() {
        private val vera = BitmapPainter(immagine)
        override val intrinsicSize get() = vera.intrinsicSize
        override fun DrawScope.onDraw() = clipPath(Path().apply { addRoundRect(RoundRect(Rect(Offset.Zero, size), CornerRadius(size.width / 6))) }) { with(vera) { draw(size) } }
    }
}
