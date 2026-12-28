package red.filo.app.aree.condividere

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.OutputStream
import kotlin.math.max
import kotlin.math.roundToInt

/** Un PDF aperto da Android, che le pagine le conta e le disegna. Aprirlo lancia `SecurityException` se vuole una password. */
internal class PagineDisegnate(file: File) : Closeable {
    private val aperto = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    private val lettore = try {
        PdfRenderer(aperto)
    } catch (e: Throwable) {
        aperto.close()
        throw e
    }

    val quante get() = lettore.pageCount

    /** La pagina [quale], contata da 1, sul bianco. Android ne tiene aperta una alla volta: chi chiama aspetta. */
    @Synchronized
    fun disegna(quale: Int, misura: (larga: Int, alta: Int) -> Pair<Int, Int>): Pair<Bitmap, Pair<Int, Int>> = lettore.openPage(quale - 1).use { pagina ->
        val (larga, alta) = misura(pagina.width, pagina.height)
        val foglio = Bitmap.createBitmap(max(1, larga), max(1, alta), Bitmap.Config.ARGB_8888)
        foglio.eraseColor(Color.WHITE)
        pagina.render(foglio, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        foglio to (pagina.width to pagina.height)
    }

    @Synchronized
    override fun close() = lettore.close()
}

/**
 * Le [pagine] di un PDF rifatte come foto delle pagine: per uno protetto, che si apre ma che il modello rifiuta, e per uno
 * scritto in un modo che `tagliaPdf` non capisce.
 */
internal fun ridisegnaPdf(da: PagineDisegnate, pagine: IntRange, a: OutputStream, fatte: (Int) -> Unit = {}) {
    var scritti = 0L
    val dove = mutableListOf<Long>()
    fun scrivi(byte: ByteArray) { a.write(byte); scritti += byte.size }
    fun oggetto(testo: String, flusso: ByteArray? = null) {
        dove += scritti
        scrivi("${dove.size} 0 obj\n$testo".toByteArray())
        if (flusso != null) { scrivi("\nstream\n".toByteArray()); scrivi(flusso); scrivi("\nendstream".toByteArray()) }
        scrivi("\nendobj\n".toByteArray())
    }
    scrivi("%PDF-1.7\n".toByteArray())
    oggetto("<</Type/Catalog/Pages 2 0 R>>")
    oggetto("<</Type/Pages/Count ${pagine.count()}/Kids[${pagine.mapIndexed { i, _ -> "${3 + i * 3} 0 R" }.joinToString(" ")}]>>")
    pagine.forEachIndexed { i, quale ->
        val (foglio, punti) = da.disegna(quale) { larga, alta ->
            val scala = LATO_PAGINA / max(larga, alta)
            (larga * scala).roundToInt() to (alta * scala).roundToInt()
        }
        val foto = ByteArrayOutputStream().also { foglio.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray()
        val (larga, alta) = punti
        val questa = 3 + i * 3
        oggetto("<</Type/Page/Parent 2 0 R/MediaBox[0 0 $larga $alta]/Contents ${questa + 1} 0 R/Resources<</XObject<</F ${questa + 2} 0 R>>>>>>")
        val disegno = "$larga 0 0 $alta 0 0 cm /F Do".toByteArray()
        oggetto("<</Length ${disegno.size}>>", disegno)
        oggetto("<</Type/XObject/Subtype/Image/Width ${foglio.width}/Height ${foglio.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${foto.size}>>", foto)
        foglio.recycle()
        fatte(i + 1)
    }
    val indice = scritti
    scrivi("xref\n0 ${dove.size + 1}\n0000000000 65535 f \n".toByteArray())
    dove.forEach { scrivi((it.toString().padStart(10, '0') + " 00000 n \n").toByteArray()) }
    scrivi("trailer\n<</Size ${dove.size + 1}/Root 1 0 R>>\nstartxref\n$indice\n%%EOF\n".toByteArray())
}

/** Una pagina A4 a questa misura si legge ancora bene, e pesa circa 200 kB. */
private const val LATO_PAGINA = 1568f
