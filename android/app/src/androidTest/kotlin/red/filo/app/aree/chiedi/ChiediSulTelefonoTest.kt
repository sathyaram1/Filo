package red.filo.app.aree.chiedi

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.app.NotificationManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.pdf.PdfDocument
import android.os.Build
import android.os.ParcelFileDescriptor.AutoCloseInputStream
import android.util.Base64
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.WorkManager
import java.io.File
import java.io.OutputStream
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.servizi

/** Ciò che sul computer è finto: la cifra del telefono, gli avvisi, il lavoro che aspetta la rete, foto e PDF. Nessuna domanda parte. */
@RunWith(AndroidJUnit4::class)
class ChiediSulTelefonoTest {
    private val strumenti = InstrumentationRegistry.getInstrumentation()
    private val app = strumenti.targetContext.applicationContext

    private fun diario() = AutoCloseInputStream(strumenti.uiAutomation.executeShellCommand("logcat -d -s ActivityTaskManager")).use { it.readBytes() }.decodeToString().lines().takeLast(15).joinToString("\n")

    @Test
    fun laChiaveCifrataDalTelefonoSiRileggeEUnaRovinataValeComeAssente() {
        val chiave = "sk-ant-api03-ChiaveInventataPerLeProve_0001"
        val chiusa = CifraDelTelefono.chiudi(chiave)
        assertFalse("ChiaveInventata" in chiusa)
        assertEquals(chiave, CifraDelTelefono.apri(chiusa))
        assertNull(CifraDelTelefono.apri(chiusa.dropLast(6) + "AAAAAA"))
    }

    @Test
    fun lAvvisoNonSuonaEIlToccoApreIlFiloSuQuellaRisposta() {
        if (Build.VERSION.SDK_INT >= 33) strumenti.uiAutomation.grantRuntimePermission(app.packageName, Manifest.permission.POST_NOTIFICATIONS)
        val gestore = app.getSystemService(NotificationManager::class.java)
        val avvisi = AvvisiDelTelefono(app.servizi)
        fun mio() = gestore.activeNotifications.find { it.id == 4321 }
        fun entro(vero: () -> Boolean) = (1..200).any { vero().also { ok -> if (!ok) Thread.sleep(100) } }
        avvisi.risposta(4321, "Sono le **dieci**")
        assertTrue(entro { mio() != null })
        val avviso = mio()!!.notification
        assertEquals("Sono le dieci", avviso.extras.getCharSequence("android.text").toString())
        assertEquals(NotificationManager.IMPORTANCE_LOW, gestore.getNotificationChannel(avviso.channelId).importance)
        // Dalla casa, qualunque prova sia venuta prima: è da lì che si tocca un avviso.
        strumenti.uiAutomation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
        avviso.contentIntent.send()
        val aperto = entro { app.servizi.navigazione.pila.value.any { it.schermata == Navigazione.FILO && it.argomento == "4321" } }
        // Un rifiuto di Android a chi apre da dietro sta solo nel suo diario.
        assertTrue(if (aperto) "" else "non si è aperto. Android dice: ${diario()}", aperto)
        avvisi.togliTutti()
        assertTrue(entro { mio() == null })
    }

    @Test
    fun ilLavoroCheFinisceLeDomandeRestaScrittoInAndroid() {
        LavoroInSottofondo.metti(app)
        assertEquals(1, WorkManager.getInstance(app).getWorkInfosForUniqueWork(LavoroInSottofondo.NOME).get(10, TimeUnit.SECONDS).size)
    }

    private val allegati = Allegati(app)

    /** Un file di un'altra app: sta fuori dalla cartella privata di Filo. */
    private fun file(nome: String, scrivi: (OutputStream) -> Unit) = File(app.externalCacheDir, nome).apply { outputStream().use(scrivi) }
    private fun pdf(nome: String, pagine: Int) = file(nome) { dove ->
        PdfDocument().run { repeat(pagine) { finishPage(startPage(PdfDocument.PageInfo.Builder(200, 300, it + 1).create())) }; writeTo(dove); close() }
    }.let { Allegato.File(it.toUri().toString(), nome, "application/pdf") }

    @Test
    fun unaFotoGrandeParteRimpicciolitaEIntera() = runBlocking {
        val foto = file("foto.png") { Bitmap.createBitmap(6_400, 3_200, Bitmap.Config.RGB_565).compress(Bitmap.CompressFormat.PNG, 100, it) }
        val copia = allegati.copia(Allegato.Immagine(foto.toUri().toString(), "image/png"))
        assertTrue(foto.delete())
        val fonte = allegati.blocchi(copia, "c").single { it.getString("type") == "image" }.getJSONObject("source")
        assertEquals("image/jpeg", fonte.getString("media_type"))
        val mandata = Base64.decode(fonte.getString("data"), Base64.NO_WRAP).let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        assertTrue("${mandata.width}", mandata.width in 1_560..1_600)
        assertEquals(2f, mandata.width.toFloat() / mandata.height, 0.01f)
        allegati.butta(copia)
    }

    @Test
    fun unaFirmaSuTrasparenteSiLeggeAncora() = runBlocking {
        for (inchiostro in listOf(Color.BLACK, Color.WHITE)) {
            val firma = Bitmap.createBitmap(200, 100, Bitmap.Config.ARGB_8888).apply { for (x in 40 until 160) for (y in 40 until 60) setPixel(x, y, inchiostro) }
            val copia = allegati.copia(Allegato.Immagine(file("firma.png") { firma.compress(Bitmap.CompressFormat.PNG, 100, it) }.toUri().toString(), "image/png"))
            val mandata = BitmapFactory.decodeFile(copia.dove!!.toUri().path)
            fun luce(x: Int, y: Int) = Color.green(mandata.getPixel(x, y))
            assertTrue("il segno si confonde col fondo: ${luce(100, 50)} e ${luce(10, 10)}", abs(luce(100, 50) - luce(10, 10)) > 200)
            allegati.butta(copia)
        }
    }

    @Test
    fun unPdfSiPagaAPagineEQuelloCheNonSiPuoLeggereNonParte() = runBlocking {
        val copia = allegati.copia(pdf("tre.pdf", 3))
        assertEquals(3 * allegati.peso(allegati.copia(pdf("una.pdf", 1)))!!, allegati.peso(copia))
        assertEquals(1, allegati.blocchi(copia, "c").count { it.getString("type") == "document" })
        allegati.butta(copia)
        suspend fun rifiuto(a: Allegato) = runCatching { allegati.copia(a) }.exceptionOrNull()?.message
        assertEquals("«lungo.pdf» è troppo lungo per una domanda sola: 101 pagine, al massimo 100", rifiuto(pdf("lungo.pdf", 101)))
        val rovinato = file("rovinato.pdf") { it.write("%PDF-1.4 niente".toByteArray()) }
        assertEquals("Non riesco ad aprire «rovinato.pdf»: se ha una password, toglila prima", rifiuto(Allegato.File(rovinato.toUri().toString(), "rovinato.pdf", "application/pdf")))
    }
}
