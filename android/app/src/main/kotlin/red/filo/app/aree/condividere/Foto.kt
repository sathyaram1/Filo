package red.filo.app.aree.condividere

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.PorterDuff
import android.graphics.Rect
import android.media.ExifInterface
import android.os.Build
import java.io.File
import java.io.IOException
import red.filo.app.comune.contratti.LimitiDelModello

/** [pezzi]: in quante foto la guarda il modello, vedi [strisce]. */
internal data class FotoPronta(val senzaPosizione: Boolean, val pezzi: Int = 1)

/** Una schermata lunga aperta occupa fino a 160 MB: due insieme farebbero chiudere Filo. */
private val UNA_LUNGA = Any()

/**
 * Riscrive la foto [da] in [a]: dritta, alla misura che serve ([misuraTenuta]), e senza niente di ciò che non si vede (dove,
 * quando, con che telefono). Sempre JPEG. Lancia se non si apre.
 */
internal fun preparaFoto(da: File, a: File, limiti: LimitiDelModello): FotoPronta {
    val dati = runCatching { ExifInterface(da.path) }.getOrNull()
    fun riscrivi(): Int {
        val foto = if (Build.VERSION.SDK_INT >= 28) aperta(da, limiti) else apertaDaVecchiAndroid(da, dati, limiti)
        val piena = foto.senzaTrasparenza()
        a.outputStream().use { if (!piena.compress(Bitmap.CompressFormat.JPEG, 90, it)) throw IOException("foto non scritta") }
        return strisce(piena.width, piena.height, limiti).size.also { piena.recycle() }
    }
    val (larga, alta) = misure(da)
    val pezzi = if (strisce(minOf(larga, alta), maxOf(larga, alta), limiti).size > 1) synchronized(UNA_LUNGA) { riscrivi() } else riscrivi()
    return FotoPronta(dati?.getLatLong(FloatArray(2)) == true, pezzi)
}

/** Senza aprirla. Un lato è negativo se non è una foto. */
private fun misure(foto: File): Pair<Int, Int> =
    BitmapFactory.Options().apply { inJustDecodeBounds = true }.also { BitmapFactory.decodeFile(foto.path, it) }.let { it.outWidth to it.outHeight }

@androidx.annotation.RequiresApi(28)
private fun aperta(da: File, limiti: LimitiDelModello): Bitmap =
    ImageDecoder.decodeBitmap(ImageDecoder.createSource(da)) { decoder, cosa, _ ->
        val (larga, alta) = misuraTenuta(cosa.size.width, cosa.size.height, limiti)
        decoder.setTargetSize(larga, alta)
        // Quella nella memoria della grafica non si può ridisegnare.
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.isMutableRequired = true
    }

/** `ImageDecoder` raddrizza da sé, e c'è da Android 9. */
private fun apertaDaVecchiAndroid(da: File, dati: ExifInterface?, limiti: LimitiDelModello): Bitmap {
    val (primaLarga, primaAlta) = misure(da)
    if (primaLarga <= 0) throw IOException("foto illeggibile")
    val (larga, alta) = misuraTenuta(primaLarga, primaAlta, limiti)
    val scelta = BitmapFactory.Options().apply { inSampleSize = (primaLarga / larga).coerceAtLeast(1); inMutable = true }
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
    return if (giro.isIdentity) letta else Bitmap.createBitmap(letta, 0, 0, letta.width, letta.height, giro, true)
}

/** Il JPEG non ha la trasparenza, e al suo posto metterebbe il nero: una scritta nera sparirebbe. */
private fun Bitmap.senzaTrasparenza(): Bitmap {
    if (!hasAlpha()) return this
    // Il bianco si mette dietro, senza una seconda copia: di una schermata lunga non ci starebbe.
    if (isMutable) return also { Canvas(it).drawColor(Color.WHITE, PorterDuff.Mode.DST_OVER) }
    val piena = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    Canvas(piena).apply { drawColor(Color.WHITE); drawBitmap(this@senzaTrasparenza, 0f, 0f, null) }
    return piena
}

/** Le [strisce] di una foto già preparata. */
internal fun strisceDi(foto: File, limiti: LimitiDelModello): List<IntRange> = misure(foto).let { (larga, alta) -> strisce(larga, alta, limiti) }

/** Solo quelle righe: intera, una schermata lunga è troppo grande anche da disegnare. */
internal fun righeDi(foto: File, quali: (alta: Int) -> IntRange): Bitmap {
    @Suppress("DEPRECATION") // Quella senza il secondo argomento c'è da Android 12.
    val aperta = BitmapRegionDecoder.newInstance(foto.path, false) ?: throw IOException("foto illeggibile")
    return try {
        val righe = quali(aperta.height)
        aperta.decodeRegion(Rect(0, righe.first, aperta.width, righe.last + 1), null) ?: throw IOException("foto illeggibile")
    } finally {
        aperta.recycle()
    }
}

/** Una di [quante] parti uguali, senza niente di ripetuto: per chi la guarda. */
internal fun parteDi(foto: File, quale: Int, quante: Int): Bitmap = righeDi(foto) { alta -> alta * quale / quante until alta * (quale + 1) / quante }
