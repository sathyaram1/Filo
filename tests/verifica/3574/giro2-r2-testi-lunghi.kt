package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello

@RunWith(AndroidJUnit4::class)
class Giro2TestiTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    /**
     * Misurati con due tokenizzatori aperti (cl100k e o200k): una chat esportata, con data e ora a ogni riga, sta a 2,2-2,4
     * byte per token, un CSV di numeri a 1,7. La pagina dei prezzi di Claude dice che i suoi ne fanno anche il 30% in più di
     * prima. Qui si prende il valore più favorevole.
     */
    private fun ciStaDavvero(byte: Long, bytePerToken: Double, che: String) {
        val file = conLePagine(Allegato.File("file:///x", "$che.txt", "text/plain", byte, (byte / LETTERE_PER_PAGINA).toInt()), LimitiDelModello())
        val lette = if (file.da == null) byte else byte * (file.a!! - file.da!! + 1) / file.pagine!!
        assertTrue("$che: Filo manda $lette byte, cioè ${(lette / bytePerToken).toLong()} token", lette / bytePerToken <= 1_000_000)
    }

    @Test
    fun `r2 una chat esportata di molti anni sta davvero nel modello`() = ciStaDavvero(2_600_000, 2.4, "chat")

    @Test
    fun `r2 di una chat più lunga anche il primo pezzo sta davvero nel modello`() = ciStaDavvero(6_000_000, 2.4, "chat")

    @Test
    fun `r2 una tabella di numeri sta davvero nel modello`() = ciStaDavvero(2_600_000, 1.7, "tabella")

    @Test
    fun `r3 più testi condivisi insieme arrivano tutti`() {
        val intento = Intent(Intent.ACTION_SEND_MULTIPLE).setType("text/plain").putCharSequenceArrayListExtra(Intent.EXTRA_TEXT, arrayListOf<CharSequence>("latte", "uova"))
        val arrivo = leggiArrivo(intento, app.contentResolver)
        assertEquals("$arrivo", 2, arrivo.pronti.size)
    }

    /** Il numero dopo `\bin` dice quanti byte saltare: in un file rovinato o fatto apposta supera quelli che ci sono. */
    @Test
    fun `r4 un RTF rovinato si legge in un attimo`() {
        val da = File.createTempFile("rovinato", ".rtf").apply { writeText("{\\rtf1 ciao {\\pict\\bin2147483647 x} dopo}") }
        val lettura = thread(isDaemon = true) { rtfInTesto(da, File.createTempFile("rovinato", ".txt")) }
        lettura.join(10_000)
        assertFalse("dopo 10 secondi sta ancora leggendo 40 byte", lettura.isAlive)
    }
}
