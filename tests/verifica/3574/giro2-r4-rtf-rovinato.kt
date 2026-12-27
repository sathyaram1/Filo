package red.filo.app.aree.condividere

import java.io.File
import kotlin.concurrent.thread
import org.junit.Assert.assertFalse
import org.junit.Test

class Giro2RtfTest {
    /** Il numero dopo `\bin` dice quanti byte saltare: in un file rovinato o fatto apposta supera quelli che ci sono. */
    @Test
    fun `r4 un RTF rovinato si legge in un attimo`() {
        val da = File.createTempFile("rovinato", ".rtf").apply { writeText("{\\rtf1 ciao {\\pict\\bin2147483647 x} dopo}") }
        val lettura = thread(isDaemon = true) { rtfInTesto(da, File.createTempFile("rovinato", ".txt")) }
        lettura.join(10_000)
        assertFalse("dopo 10 secondi sta ancora leggendo 40 byte", lettura.isAlive)
    }
}
