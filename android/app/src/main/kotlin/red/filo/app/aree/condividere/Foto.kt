package red.filo.app.aree.condividere

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.os.Build
import java.io.File
import java.io.IOException
import red.filo.app.comune.contratti.LimitiDelModello

/** [pezzi]: vedi [strisce]. */
internal data class FotoPronta(val senzaPosizione: Boolean, val pezzi: Int)

/**
 * Riscrive la foto [da] in [a]: dritta, alla misura che il modello guarda, e senza niente di ciò che non si vede (dove,
 * quando, con che telefono). Sempre JPEG. Lancia se non si apre.
 */
internal fun preparaFoto(da: File, a: File, limiti: LimitiDelModello): FotoPronta {
    val dati = runCatching { ExifInterface(da.path) }.getOrNull()
    val pezzi = UNA_ALLA_VOLTA.withPermitBlocking {
        val foto = if (Build.VERSION.SDK_INT >= 28) aperta(da, limiti) else apertaDaVecchiAndroid(da, dati, limiti)
        val piena = foto.senzaTrasparenza()
        a.outputStream().use { if (!piena.compress(Bitmap.CompressFormat.JPEG, 90, it)) throw IOException("foto non scritta") }
        strisce(piena.width, piena.height, limiti).size.also { piena.recycle() }
    }
    return FotoPronta(dati?.getLatLong(FloatArray(2)) == true, pezzi)
}

@androidx.annotation.RequiresApi(28)
private fun aperta(da: File, limiti: LimitiDelModello): Bitmap =
    ImageDecoder.decodeBitmap(ImageDecoder.createSource(da)) { decoder, cosa, _ ->
        val (larga, alta) = misuraFoto(cosa.size.width, cosa.size.height, limiti)
        decoder.setTargetSize(larga, alta)
        // Quella nella memoria della grafica non si può ridisegnare.
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
    }

/** `ImageDecoder` raddrizza da sé, e c'è da Android 9. */
private fun apertaDaVecchiAndroid(da: File, dati: ExifInterface?, limiti: LimitiDelModello): Bitmap {
    val misure = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(da.path, misure)
    if (misure.outWidth <= 0) throw IOException("foto illeggibile")
    val (larga, alta) = misuraFoto(misure.outWidth, misure.outHeight, limiti)
    val scelta = BitmapFactory.Options().apply { inSampleSize = (misure.outWidth / larga).coerceAtLeast(1) }
    val letta = BitmapFactory.decodeFile(da.path, scelta) ?: throw IOException("foto illeggibile")
    val giro = Matrix().apply {
        setScale(larga.toFloat() / letta.width, alta.toFloat() / letta.height)
        when (dati?.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> { postRotate(90f); postScale(-1f, 1f) }
            ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> { postRotate(270f); postScale(-1f, 1f) }
            ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(270f)
        }
    }
    return Bitmap.createBitmap(letta, 0, 0, letta.width, letta.height, giro, true)
}

/** Il JPEG non ha la trasparenza, e al suo posto metterebbe il nero: una scritta nera sparirebbe. */
private fun Bitmap.senzaTrasparenza(): Bitmap {
    if (!hasAlpha()) return this
    val piena = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    Canvas(piena).apply { drawColor(Color.WHITE); drawBitmap(this@senzaTrasparenza, 0f, 0f, null) }
    return piena
}
