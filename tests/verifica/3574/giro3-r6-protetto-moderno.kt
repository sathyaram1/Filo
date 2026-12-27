package red.filo.app.aree.condividere

import android.app.Application
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.ServiziFinti

/** Come Android: apre un PDF protetto che non chiede la password, e ne disegna le pagine. */
private object Giro3Officina : Officina {
    override fun foto(da: File, a: File, limiti: LimitiDelModello) = da.copyTo(a).let { FotoPronta(false) }
    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File) = listOf(foto)
    override fun pagine(pdf: File) = 5
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = a.writeText("ridisegnato")
}

@RunWith(AndroidJUnit4::class)
class Giro3CopieTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val ambito = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servizi = ServiziFinti(app, ambito = ambito)

    @Before
    fun prepara() {
        Robolectric.buildContentProvider(AltraApp::class.java).create("altra.app")
    }

    @After
    fun spegni() = ambito.cancel()

    /** La protezione cifra anche i pacchi di oggetti: aperti così non si leggono. L'indice resta in chiaro. */
    private fun modernoProtetto(): ByteArray {
        val byte = String(PdfDiProva.moderno(), Charsets.ISO_8859_1).replace("/Root 1 0 R", "/Root 1 0 R/Encrypt 9 0 R").toByteArray(Charsets.ISO_8859_1)
        val pacco = String(byte, Charsets.ISO_8859_1).let { it.indexOf("stream\n", it.indexOf("30 0 obj")) + 7 }
        for (i in pacco until pacco + 20) byte[i] = (byte[i].toInt() xor 0x5A).toByte()
        return byte
    }

    private fun tenuto(byte: ByteArray): String {
        val argomenti = ArgomentiVeri(servizi, Giro3Officina).apply { avvia() }
        val uri = "content://altra.app/conto.pdf".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(uri) { byte.inputStream() }
        argomenti.accogli(uri, "application/pdf")
        runBlocking { argomenti.finiteLeCopie() }
        return argomenti.copia(servizi.bozza.contenuto.value.allegati.single().chi).readText().take(11)
    }

    @Test
    fun `r6 un PDF protetto alla maniera vecchia si tiene ridisegnato`() = assertEquals("ridisegnato", tenuto(PdfDiProva.protetto()))

    @Test
    fun `r6 un PDF protetto alla maniera moderna si tiene ridisegnato`() = assertEquals("ridisegnato", tenuto(modernoProtetto()))

    @Test
    fun `r7 all'avvio, con una copia che non serve più, spariscono anche i suoi pezzi`() {
        val copia = File(app.filesDir, "allegati/di-un-altra-volta").apply { parentFile!!.mkdirs(); writeText("GIF8") }
        val pezzo = File(app.cacheDir, "allegati/di-un-altra-volta-0-2575.jpg").apply { parentFile!!.mkdirs(); writeText("GIF8") }
        ArgomentiVeri(servizi, Giro3Officina, Attese(avanzi = -1_000)).avvia()
        runBlocking { withTimeoutOrNull(5_000) { while (copia.exists() || pezzo.exists()) delay(20) } }
        assertFalse("la copia è rimasta", copia.exists())
        assertFalse("la copia è sparita, il pezzo è rimasto", pezzo.exists())
    }
}
