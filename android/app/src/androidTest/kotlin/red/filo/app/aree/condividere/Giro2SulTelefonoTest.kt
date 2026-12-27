package red.filo.app.aree.condividere

import android.app.Application
import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.ExifInterface
import android.net.Uri
import android.provider.MediaStore
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.core.content.contentValuesOf
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.chi

/** Verifica del giro 2: esce dal ramo prima della registrazione. */
@RunWith(AndroidJUnit4::class)
class Giro2SulTelefonoTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi
    private val nellaBarra get() = servizi.bozza.contenuto.value.allegati
    private val nellaGalleria = mutableListOf<Uri>()

    @Before
    fun vuota() = servizi.bozza.togli(nellaBarra)

    @After
    fun pulisci() {
        nellaGalleria.forEach { app.contentResolver.delete(it, null, null) }
        servizi.bozza.togli(nellaBarra)
        servizi.bozza.scordaITolti()
        servizi.navigazione.allaBase()
    }

    /** Dodici megapixel tutti rossi. */
    private fun rossa(conPosizione: Boolean): Uri {
        val file = File(app.cacheDir, "rossa.jpg")
        val foto = Bitmap.createBitmap(4000, 3000, Bitmap.Config.ARGB_8888)
        Canvas(foto).apply { drawColor(Color.RED); drawText("mare", 100f, 200f, Paint().apply { textSize = 90f }) }
        file.outputStream().use { foto.compress(Bitmap.CompressFormat.JPEG, 95, it) }
        foto.recycle()
        if (conPosizione) ExifInterface(file.path).apply {
            setAttribute(ExifInterface.TAG_GPS_LATITUDE, "45/1,0/1,0/1")
            setAttribute(ExifInterface.TAG_GPS_LATITUDE_REF, "N")
            setAttribute(ExifInterface.TAG_GPS_LONGITUDE, "10/1,0/1,0/1")
            setAttribute(ExifInterface.TAG_GPS_LONGITUDE_REF, "E")
            saveAttributes()
        }
        val uri = app.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, contentValuesOf(MediaStore.MediaColumns.DISPLAY_NAME to "IMG_${System.nanoTime()}.jpg", MediaStore.MediaColumns.MIME_TYPE to "image/jpeg"))!!
        nellaGalleria += uri
        app.contentResolver.openOutputStream(uri)!!.use { a -> file.inputStream().use { it.copyTo(a) } }
        return uri
    }

    private fun condividi(uri: Uri) = Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("image/jpeg")
        .putExtra(Intent.EXTRA_REFERRER, "android-app://altra.app".toUri()).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        .putExtra(Intent.EXTRA_STREAM, uri).apply { clipData = ClipData.newRawUri(null, uri) }

    private fun Bitmap.rossi(): Int = (0 until width step 4).sumOf { x -> (0 until height step 4).count { y -> getPixel(x, y).let { Color.red(it) > 200 && Color.green(it) < 60 && Color.blue(it) < 60 } } }

    private fun rossiDopo(conPosizione: Boolean, subito: () -> Unit = {}): Int {
        val uri = rossa(conPosizione)
        ActivityScenario.launch<AttivitaCondividi>(condividi(uri)).use {
            subito()
            schermo.waitForIdle()
            runBlocking { Condividere.argomentiDi(servizi).finiteLeCopie() }
            schermo.onNodeWithContentDescription("Scrivi a Filo").runCatching { fetchSemanticsNode() }
            schermo.waitForIdle()
            Thread.sleep(3_000)
            assertEquals("la copia è rossa", 255, Color.red(BitmapFactory.decodeFile(Condividere.argomentiDi(servizi).copia((nellaBarra.single() as Allegato.Immagine).chi).path).getPixel(1_000, 1_000)))
            return takeScreenshot().copy(Bitmap.Config.ARGB_8888, false).rossi()
        }
    }

    @Test
    fun conLaPosizioneLAnteprimaSiVede() = rossiDopo(true).let { assertTrue("punti rossi: $it", it > 100) }

    @Test
    fun senzaPosizioneLAnteprimaSiVede() = rossiDopo(false).let { assertTrue("punti rossi: $it", it > 100) }

    @Test
    fun apertaMentreSiCopiaPoiSiVede() = rossiDopo(false) { servizi.argomenti.apri(nellaBarra.single()) }.let { assertTrue("punti rossi: $it", it > 1_000) }
}
