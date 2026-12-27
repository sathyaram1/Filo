package red.filo.app.aree.condividere

import android.app.Application
import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.media.ExifInterface
import android.net.Uri
import android.os.SystemClock
import android.provider.MediaStore
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.core.content.contentValuesOf
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.io.FileOutputStream
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.PezzoDiDomanda
import red.filo.app.comune.contratti.chi

/** Ciò che sul computer non c'è: foto e PDF veri, un file che sta in un'altra app, e quanto ci mette ad aprirsi. */
@RunWith(AndroidJUnit4::class)
class CondividereSulTelefonoTest {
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
    }

    private fun temporaneo(nome: String) = File(app.cacheDir, nome).apply { deleteOnExit() }

    /** Dodici megapixel presi di traverso, rossa in cima quando è dritta, scattata al Polo Nord. */
    private fun fotoGrande(): File = temporaneo("grande.jpg").also { file ->
        val foto = Bitmap.createBitmap(4000, 3000, Bitmap.Config.ARGB_8888)
        Canvas(foto).apply { drawColor(Color.BLUE); drawRect(0f, 0f, 1000f, 3000f, Paint().apply { color = Color.RED }) }
        FileOutputStream(file).use { foto.compress(Bitmap.CompressFormat.JPEG, 95, it) }
        foto.recycle()
        ExifInterface(file.path).apply {
            setAttribute(ExifInterface.TAG_ORIENTATION, "6")
            setAttribute(ExifInterface.TAG_GPS_LATITUDE, "89/1,59/1,0/1")
            setAttribute(ExifInterface.TAG_GPS_LATITUDE_REF, "N")
            setAttribute(ExifInterface.TAG_GPS_LONGITUDE, "10/1,0/1,0/1")
            setAttribute(ExifInterface.TAG_GPS_LONGITUDE_REF, "E")
            setAttribute(ExifInterface.TAG_MODEL, "Telefono inventato")
            saveAttributes()
        }
    }

    private fun pdf(pagine: Int): File = temporaneo("lungo.pdf").also { file ->
        val documento = PdfDocument()
        repeat(pagine) { i ->
            documento.startPage(PdfDocument.PageInfo.Builder(300, 400, i + 1).create()).let {
                // Ogni pagina ha la sua altezza di nero: si riconosce guardandola.
                it.canvas.drawRect(0f, 0f, 300f, i + 1f, Paint())
                it.canvas.drawText("Pagina ${i + 1}", 40f, 390f, Paint())
                documento.finishPage(it)
            }
        }
        file.outputStream().use(documento::writeTo)
        documento.close()
    }

    /** Nella galleria del telefono, che è un'altra app: Filo ne riceve solo l'indirizzo. */
    private fun inGalleria(foto: File): Uri {
        val uri = app.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, contentValuesOf(MediaStore.MediaColumns.DISPLAY_NAME to "IMG_${System.nanoTime()}.jpg", MediaStore.MediaColumns.MIME_TYPE to "image/jpeg"))!!
        nellaGalleria += uri
        app.contentResolver.openOutputStream(uri)!!.use { a -> foto.inputStream().use { it.copyTo(a) } }
        return uri
    }

    private fun condividi(azione: String, tipo: String, vararg uri: Uri) = Intent(app, AttivitaCondividi::class.java).setAction(azione).setType(tipo)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply {
            if (azione == Intent.ACTION_SEND) putExtra(Intent.EXTRA_STREAM, uri.single()) else putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uri.toList()))
            clipData = ClipData.newRawUri(null, uri.first()).apply { uri.drop(1).forEach { addItem(ClipData.Item(it)) } }
        }

    private fun aspettaLeCopie() = runBlocking { Condividere.argomentiDi(servizi).finiteLeCopie() }
    private fun copiaDi(allegato: Allegato) = Condividere.argomentiDi(servizi).copia(allegato.chi)

    @Test
    fun treFotoGrandiDallaGalleriaSonoSubitoNellaBarraDritteESenzaPosizione() {
        val foto = fotoGrande()
        val tre = Array(3) { inGalleria(foto) }
        val prima = SystemClock.elapsedRealtime()
        ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND_MULTIPLE, "image/*", *tre)).use {
            schermo.onNode(hasSetTextAction()).assertIsDisplayed()
            val pronta = SystemClock.elapsedRealtime() - prima
            // La promessa è mezzo secondo su un telefono vero: questo, finto e senza scheda grafica, è molto più lento.
            android.util.Log.i("FiloProve", "barra pronta in $pronta ms con tre foto da 12 megapixel")
            assertTrue("barra pronta in $pronta ms", pronta < 5_000)
            aspettaLeCopie()
            schermo.waitForIdle()
            assertEquals(1, nellaBarra.size)
            takeScreenshot().writeToTestStorage("condivisa")
        }
        val tenuta = nellaBarra.single() as Allegato.Immagine
        assertTrue(tenuta.senzaPosizione)
        val dati = ExifInterface(copiaDi(tenuta).path)
        assertFalse("la posizione non c'è più", dati.getLatLong(FloatArray(2)))
        assertEquals("né con che telefono", null, dati.getAttribute(ExifInterface.TAG_MODEL))
        val dritta = BitmapFactory.decodeFile(copiaDi(tenuta).path)
        assertTrue("${dritta.width}×${dritta.height}", dritta.height > dritta.width && dritta.height <= LimitiDelModello().latoFoto)
        assertTrue("il rosso è in cima", Color.red(dritta.getPixel(dritta.width / 2, dritta.height / 8)) > 200)
        assertTrue("e il blu sotto", Color.blue(dritta.getPixel(dritta.width / 2, dritta.height * 7 / 8)) > 200)
    }

    @Test
    fun unPdfDiDuecentoPagineEntraInteroEDiUnoSceltoEsconoSoloQuellePagine() {
        val duecento = pdf(200)
        val limiti = LimitiDelModello()
        assertEquals(200, OfficinaVera.pagine(duecento))
        val chi = Uri.fromFile(copiaDi(Allegato.File("file:///prova-pdf", "", PDF))).toString()
        try {
            duecento.copyTo(copiaDi(Allegato.File(chi, "", PDF)), overwrite = true)
            val scelte = Allegato.File(chi, "lungo.pdf", PDF, duecento.length(), 200, 150, 152)
            assertEquals("ci sta intero", null, conLePagine(scelte.copy(da = null, a = null), limiti).da)
            val mandato = runBlocking { servizi.argomenti.perIlModello(listOf(Messaggio.DellUtente("?", listOf(scelte)))) }
                .single().pezzi.filterIsInstance<PezzoDiDomanda.Pdf>().single().file
            assertEquals(listOf(150, 151, 152), altezzeDelNero(mandato))
            assertTrue("${mandato.length()} byte su ${duecento.length()}", mandato.length() < duecento.length() / 2)
            assertTrue("il testo resta testo", "/Font" in mandato.readText(Charsets.ISO_8859_1))

            val ridisegnato = temporaneo("ridisegnato.pdf")
            OfficinaVera.ridisegna(duecento, 150..152, ridisegnato) {}
            assertEquals(listOf(150, 151, 152), altezzeDelNero(ridisegnato))
        } finally {
            copiaDi(Allegato.File(chi, "", PDF)).delete()
        }
    }

    private fun altezzeDelNero(pdf: File) = PagineDisegnate(pdf).use { aperto ->
        (1..aperto.quante).map { p ->
            val foglio = aperto.disegna(p) { larga, alta -> larga to alta }.first
            (0 until foglio.height).takeWhile { Color.red(foglio.getPixel(150, it)) < 128 }.size
        }
    }

    @Test
    fun ilTestoSelezionatoInUnAltraAppArrivaNellaBarraESottoPassaLaTastiera() {
        val scelto = Intent(Intent.ACTION_PROCESS_TEXT).setType("text/plain").putExtra(Intent.EXTRA_PROCESS_TEXT, "Il canone è di 640 euro").putExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, true)
        // Come lo cerca un'altra app: fra chi si offre su un testo selezionato.
        val offerto = app.packageManager.queryIntentActivities(scelto, 0).single { it.activityInfo.packageName == app.packageName }
        assertEquals("Chiedi a Filo", offerto.loadLabel(app.packageManager).toString())
        ActivityScenario.launch<AttivitaCondividi>(scelto.setClassName(app, offerto.activityInfo.name)).use {
            schermo.onNodeWithContentDescription("Il canone è di 640 euro").assertIsDisplayed()
            schermo.waitUntil(10_000) { !servizi.bozza.vuoleLaTastiera.value }
            takeScreenshot().writeToTestStorage("testo-selezionato")
        }
    }

    @Test
    fun unFileCheNonÈCiòCheDiceNonChiudeFilo() {
        val finta = temporaneo("finta.jpg").apply { writeBytes(byteArrayOf(-1, -40, -1, -32) + ByteArray(2_000) { it.toByte() }) }
        ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND, "image/jpeg", inGalleria(finta))).use {
            aspettaLeCopie()
            schermo.onNodeWithContentDescription("rovinato", substring = true).assertIsDisplayed()
        }
        assertFalse("un indirizzo che non c'è", runCatching { app.contentResolver.openInputStream("content://nessuno/1".toUri()) }.isSuccess)
    }
}
