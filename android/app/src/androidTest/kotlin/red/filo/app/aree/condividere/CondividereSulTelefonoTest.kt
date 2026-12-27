package red.filo.app.aree.condividere

import android.accessibilityservice.AccessibilityService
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
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.core.content.contentValuesOf
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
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
    private val automa get() = InstrumentationRegistry.getInstrumentation().uiAutomation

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
    private fun fotoGrande(quale: Int, conPosizione: Boolean = true): File = temporaneo("grande.jpg").also { file ->
        val foto = Bitmap.createBitmap(4000, 3000, Bitmap.Config.ARGB_8888)
        Canvas(foto).apply { drawColor(Color.BLUE); drawRect(0f, 0f, 1000f + quale * 100, 3000f, Paint().apply { color = Color.RED }) }
        FileOutputStream(file).use { foto.compress(Bitmap.CompressFormat.JPEG, 95, it) }
        foto.recycle()
        if (conPosizione) ExifInterface(file.path).apply {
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
        // Le prove girano dentro Filo, e ciò che Filo condivide con sé non apre un'altra finestra.
        .putExtra(Intent.EXTRA_REFERRER, "android-app://altra.app".toUri())
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply {
            if (azione == Intent.ACTION_SEND) putExtra(Intent.EXTRA_STREAM, uri.single()) else putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uri.toList()))
            clipData = ClipData.newRawUri(null, uri.first()).apply { uri.drop(1).forEach { addItem(ClipData.Item(it)) } }
        }

    private fun aspettaLeCopie() = runBlocking { Condividere.argomentiDi(servizi).finiteLeCopie() }
    private fun copiaDi(allegato: Allegato) = Condividere.argomentiDi(servizi).copia(allegato.chi)

    @Test
    fun treFotoGrandiDallaGalleriaSonoSubitoNellaBarraDritteESenzaPosizione() {
        val tre = Array(3) { inGalleria(fotoGrande(it)) }
        val prima = SystemClock.elapsedRealtime()
        // Chiusa la finestra la barra torna vuota: la foto si prende finché c'è.
        val tenuta = ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND_MULTIPLE, "image/*", *tre)).use {
            schermo.onNode(hasSetTextAction()).assertIsDisplayed()
            val pronta = SystemClock.elapsedRealtime() - prima
            // La promessa è mezzo secondo su un telefono vero: questo, finto e senza scheda grafica, è molto più lento.
            android.util.Log.i("FiloProve", "barra pronta in $pronta ms con tre foto da 12 megapixel")
            assertTrue("barra pronta in $pronta ms", pronta < 5_000)
            aspettaLeCopie()
            schermo.waitForIdle()
            assertEquals(3, nellaBarra.size)
            takeScreenshot().writeToTestStorage("tre-foto")
        }
        val tenuta = nellaBarra.first() as Allegato.Immagine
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
    fun unaFotoSenzaPosizioneApertaMentreSiCopiaPoiSiVede() {
        ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND, "image/jpeg", inGalleria(fotoGrande(0, conPosizione = false)))).use {
            servizi.argomenti.apri(nellaBarra.single())
            aspettaLeCopie()
            // Un quarto della foto è rosso: aperta riempie la finestra, mentre l'anteprima nella barra ne ha un centinaio di punti.
            schermo.waitUntil(20_000) { schermo.waitForIdle(); rossi(takeScreenshot()) > 3_000 }
        }
    }

    private fun rossi(schermata: Bitmap) = schermata.copy(Bitmap.Config.ARGB_8888, false).let { foto ->
        (0 until foto.width step 4).sumOf { x -> (0 until foto.height step 4).count { y -> foto.getPixel(x, y).let { Color.red(it) > 200 && Color.green(it) < 60 && Color.blue(it) < 60 } } }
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

    @Test
    fun unaSchermataLungaSiLeggeAPezziEDaRiaperta() {
        val lunga = temporaneo("chat.png").also { file ->
            val foto = Bitmap.createBitmap(1080, 10_000, Bitmap.Config.ARGB_8888)
            val penna = Paint().apply { textSize = 42f; isAntiAlias = true }
            // Metà senza fondo: il JPEG al posto della trasparenza metterebbe il nero, e la scritta sparirebbe.
            Canvas(foto).apply { drawRect(0f, 0f, 1080f, 5_000f, Paint().apply { color = Color.WHITE }); (1..99).forEach { drawText("Riga $it: ci vediamo alle ${it % 24}", 40f, it * 100f, penna) } }
            FileOutputStream(file).use { foto.compress(Bitmap.CompressFormat.PNG, 100, it) }
            foto.recycle()
        }
        ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND, "image/png", inGalleria(lunga))).use {
            aspettaLeCopie()
            val chat = nellaBarra.single() as Allegato.Immagine
            val pezzi = runBlocking { servizi.argomenti.perIlModello(listOf(Messaggio.DellUtente("?", listOf(chat)))) }.single().pezzi.filterIsInstance<PezzoDiDomanda.Immagine>().map { BitmapFactory.decodeFile(it.file.path) }
            assertEquals(chat.pezzi to List(pezzi.size) { 1080 }, pezzi.size to pezzi.map { it.width })
            assertTrue("coprono tutta la schermata", pezzi.size > 1 && pezzi.sumOf { it.height } > 10_000 && pezzi.all { it.height <= LimitiDelModello().latoFoto })
            assertTrue("il fondo trasparente diventa bianco", Color.red(pezzi.last().getPixel(1_000, pezzi.last().height - 60)) > 240)
            servizi.argomenti.apri(chat)
            schermo.waitUntil(10_000) { schermo.onAllNodesWithContentDescription("Foto, pezzo 1 di ${pezzi.size}").fetchSemanticsNodes().isNotEmpty() }
            takeScreenshot().writeToTestStorage("schermata-lunga")
        }
    }

    @Test
    fun unaFotoComEUscitaDalSensoreSiApreEUnTiffDiceCosaFarne() {
        val grezza = temporaneo("grezza.dng").apply { writeBytes(tiff(dng = true)) }
        val scansione = temporaneo("scansione.tif").apply { writeBytes(tiff(dng = false)) }
        ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND_MULTIPLE, "image/*", inGalleria(grezza), inGalleria(scansione))).use {
            aspettaLeCopie()
            schermo.waitForIdle()
            val foto = BitmapFactory.decodeFile(copiaDi(nellaBarra.first()).path)
            assertEquals(256 to 192, foto?.let { it.width to it.height })
            assertTrue("chiara a destra", Color.green(foto.getPixel(230, 96)) > Color.green(foto.getPixel(20, 96)) + 40)
            schermo.onNodeWithContentDescription("Mandamela in JPEG", substring = true).assertIsDisplayed()
        }
    }

    /** 256×192, sempre più chiaro verso destra. Il DNG è un TIFF che dice anche come il sensore vede i colori. */
    private fun tiff(dng: Boolean): ByteArray {
        val (larga, alta) = 256 to 192
        fun corti(vararg n: Int) = ByteBuffer.allocate(n.size * 2).order(ByteOrder.LITTLE_ENDIAN).apply { n.forEach { putShort(it.toShort()) } }.array()
        fun lunghi(vararg n: Int) = ByteBuffer.allocate(n.size * 4).order(ByteOrder.LITTLE_ENDIAN).apply { n.forEach { putInt(it) } }.array()
        fun frazioni(vararg n: Int) = lunghi(*n.flatMap { listOf(it, 100) }.toIntArray())
        val punti = corti(*IntArray(larga * alta) { it % larga * 250 })
        // Numero, tipo, quanti, valore.
        val campi = mutableListOf(
            Campo(254, 4, 1, lunghi(0)), Campo(256, 4, 1, lunghi(larga)), Campo(257, 4, 1, lunghi(alta)), Campo(258, 3, 1, corti(16)), Campo(259, 3, 1, corti(1)),
            Campo(262, 3, 1, corti(if (dng) 32_803 else 1)), Campo(273, 4, 1, lunghi(8)), Campo(277, 3, 1, corti(1)), Campo(278, 4, 1, lunghi(alta)), Campo(279, 4, 1, lunghi(punti.size)),
        )
        if (dng) campi += listOf(
            Campo(33_421, 3, 2, corti(2, 2)), Campo(33_422, 1, 4, byteArrayOf(0, 1, 1, 2)), Campo(50_706, 1, 4, byteArrayOf(1, 4, 0, 0)), Campo(50_708, 2, 6, "Finta\u0000".toByteArray()),
            Campo(50_717, 4, 1, lunghi(65_535)), Campo(50_721, 10, 9, frazioni(100, 0, 0, 0, 100, 0, 0, 0, 100)), Campo(50_728, 5, 3, frazioni(100, 100, 100)), Campo(50_778, 3, 1, corti(21)),
        )
        val dopo = 8 + punti.size
        val fuori = ByteArrayOutputStream()
        val indice = ByteBuffer.allocate(2 + campi.size * 12 + 4).order(ByteOrder.LITTLE_ENDIAN).putShort(campi.size.toShort())
        for (campo in campi) {
            indice.putShort(campo.numero.toShort()).putShort(campo.tipo.toShort()).putInt(campo.quanti)
            if (campo.valore.size <= 4) indice.put(campo.valore.copyOf(4)) else { indice.putInt(dopo + indice.capacity() + fuori.size()); fuori.write(campo.valore) }
        }
        return "II*\u0000".toByteArray() + lunghi(dopo) + punti + indice.array() + fuori.toByteArray()
    }

    private class Campo(val numero: Int, val tipo: Int, val quanti: Int, val valore: ByteArray)

    private fun altezzeDelNero(pdf: File) = PagineDisegnate(pdf).use { aperto ->
        (1..aperto.quante).map { p ->
            val foglio = aperto.disegna(p) { larga, alta -> larga to alta }.first
            (0 until foglio.height).takeWhile { Color.red(foglio.getPixel(150, it)) < 128 }.size
        }
    }

    @Test
    fun ilTestoSelezionatoInUnAltraAppArrivaNellaBarraConLaTastieraAperta() {
        // Come lo cerca un'altra app: fra chi si offre su un testo selezionato.
        val scelto = Intent(Intent.ACTION_PROCESS_TEXT).setType("text/plain")
        val offerto = app.packageManager.queryIntentActivities(scelto, 0).single { it.activityInfo.packageName == app.packageName }
        assertEquals("Chiedi a Filo", offerto.loadLabel(app.packageManager).toString())
        // Lo manda la shell, che è un programma a parte e non divide le parole fra virgolette.
        automa.executeShellCommand("am start -a ${scelto.action} -t text/plain --es ${Intent.EXTRA_PROCESS_TEXT} canone:640 -n ${app.packageName}/${offerto.activityInfo.name}").close()
        schermo.waitUntil(20_000) { nellaBarra == listOf(Allegato.Testo("canone:640")) && !servizi.bozza.vuoleLaTastiera.value }
        schermo.onNodeWithContentDescription("canone:640").assertIsDisplayed()
        takeScreenshot().writeToTestStorage("testo-selezionato")
        // La tastiera, poi la finestra: la prova dopo comincia da un telefono fermo.
        repeat(2) { automa.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK); schermo.waitForIdle() }
    }

    @Test
    fun unFileCheNonÈCiòCheDiceNonChiudeFilo() {
        val finta = temporaneo("finta.jpg").apply { writeBytes(byteArrayOf(-1, -40, -1, -32) + ByteArray(2_000) { it.toByte() }) }
        ActivityScenario.launch<AttivitaCondividi>(condividi(Intent.ACTION_SEND, "image/jpeg", inGalleria(finta))).use {
            aspettaLeCopie()
            schermo.onNodeWithContentDescription("rovinato", substring = true).assertIsDisplayed()
        }
    }
}
