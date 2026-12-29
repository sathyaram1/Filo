package red.filo.app.aree.qr

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Color
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore.Images.Media
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import com.google.zxing.qrcode.encoder.Encoder
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi

/** Ciò che le prove sul computer imitano: le immagini vere, l'archivio delle foto di Android, una fotocamera che si accende e si libera. */
@RunWith(AndroidJUnit4::class)
class QrSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val codici = Qr.di(servizi).codici
    private val messe = mutableListOf<Uri>()

    private fun permetti(cosa: String, quale: Permesso) {
        InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(app.packageName, cosa)
        assertEquals(StatoPermesso.DATO, servizi.permessi.stato(quale))
    }

    @Before
    fun prepara() {
        InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(app.packageName, "android.permission.READ_MEDIA_VIDEO")
        permetti("android.permission.READ_MEDIA_IMAGES", Permesso.FOTO)
        permetti("android.permission.CAMERA", Permesso.FOTOCAMERA)
        Qr.scrivi(servizi, Qr.SCHERMATE, true)
    }

    /** Le prove che seguono trovano la casa senza codici. */
    @After
    fun pulisci() = runBlocking {
        messe.forEach { app.contentResolver.delete(it, null, null) }
        servizi.bozza.prendiTutto()
        Qr.scrivi(servizi, Qr.SCHERMATE, false)
        Qr.scrivi(servizi, Qr.SCHERMATE, true)
        servizi.archivio.codici().ultimi(50).first().forEach { codici.togli(it) }
    }

    /** Il codice in mezzo a una pagina, come in una schermata. */
    private fun metti(testo: String, cartella: String, nome: String): Uri {
        val m = Encoder.encode(testo, ErrorCorrectionLevel.M).matrix
        val passo = 400 / m.width
        val foto = Bitmap.createBitmap(1080, 2400, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.WHITE) }
        for (y in 0 until m.width * passo) for (x in 0 until m.width * passo) if (m[x / passo, y / passo].toInt() == 1) foto.setPixel(300 + x, 900 + y, Color.BLACK)
        val dove = app.contentResolver.insert(Media.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(Media.DISPLAY_NAME, nome)
            put(Media.MIME_TYPE, "image/png")
            put(Media.RELATIVE_PATH, cartella)
            put(Media.IS_PENDING, 1) // Come fa Android: finché la scrive non la vede nessuno.
        })!!
        messe += dove
        app.contentResolver.openOutputStream(dove)!!.use { foto.compress(Bitmap.CompressFormat.PNG, 100, it) }
        app.contentResolver.update(dove, ContentValues().apply { put(Media.IS_PENDING, 0) }, null, null)
        return dove
    }

    private suspend fun riga(testo: String, nellaBarra: Boolean = false): Proposta {
        fun questa(p: Proposta) = p.testo == testo && p.nellaBarra == nellaBarra
        return withTimeout(20.seconds) { codici.proposte.first { it.any(::questa) }.first(::questa) }
    }

    @Test
    fun ilCodiceDiUnaSchermataNuovaArrivaNellaRigaEQuelloDiUnAltraFotoNo() = runBlocking {
        metti("https://foto.esempio.it/", "Pictures/Vacanze", "mare.png")
        metti("https://menu.ristorante.it/12", "Pictures/Screenshots", "Screenshot_20260311.png")
        // Il dominio in evidenza dice anche che l'elenco dei domini, che sul computer si imita, qui si legge.
        assertEquals("ristorante.it", riga("Apri menu.ristorante.it").evidenza)
        assertTrue(servizi.archivio.codici().ultimi(50).first().none { "foto.esempio" in it.testo })
    }

    @Test
    fun ilCodiceDiUnaFotoMessaNellaBarraArrivaNellaRiga() = runBlocking {
        val foto = metti("WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;", "Pictures/Vacanze", "cartello.png")
        servizi.bozza.allega(Allegato.Immagine("$foto", "image/png"))
        // Mentre Filo ne fa la sua copia la foto cambia indirizzo: la riga resta dove si sta scrivendo.
        riga("Collegati al Wi-Fi Bar Roma", nellaBarra = true)
        assertTrue("la foto resta: se ne può ancora chiedere altro", servizi.bozza.contenuto.value.allegati.single() is Allegato.Immagine)
    }

    @Test
    fun laFotocameraSiAccendeDaImmaginiESiLiberaSubito() = runBlocking {
        val libere = ConcurrentHashMap<String, Boolean>()
        val guarda = object : CameraManager.AvailabilityCallback() {
            override fun onCameraAvailable(id: String) { libere[id] = true }
            override fun onCameraUnavailable(id: String) { libere[id] = false }
        }
        val camere = app.getSystemService(CameraManager::class.java)
        camere.registerAvailabilityCallback(guarda, Handler(Looper.getMainLooper()))
        try {
            val luce = withTimeout(20.seconds) { FotocameraVera(app).immagini().first { false in libere.values } }
            assertEquals(luce.larga * luce.alta, luce.punti.size)
            assertTrue("${luce.larga}×${luce.alta}: poche bastano", luce.punti.size in 1..1_000_000)
            withTimeout(5.seconds) { while (false in libere.values) delay(50) }
        } finally {
            camere.unregisterAvailabilityCallback(guarda)
        }
    }
}
