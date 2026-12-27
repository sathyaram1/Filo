package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.junit.Assert.assertEquals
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
    fun `esplora più testi insieme arrivano tutti`() {
        val intento = Intent(Intent.ACTION_SEND_MULTIPLE).setType("text/plain").putCharSequenceArrayListExtra(Intent.EXTRA_TEXT, arrayListOf<CharSequence>("latte", "uova"))
        val arrivo = leggiArrivo(intento, app.contentResolver)
        assertEquals("$arrivo", 2, arrivo.pronti.size)
    }

    @Test
    fun `esplora testi di confine`() {
        for ((testo, atteso) in listOf(
            "https://a.it/x" to Allegato.Link("https://a.it/x"),
            "  https://a.it/x \n" to Allegato.Link("https://a.it/x"),
            "HTTPS://A.IT" to Allegato.Link("HTTPS://A.IT"),
            "Guarda\n\nhttps://a.it/x" to Allegato.Link("https://a.it/x", "Guarda"),
            "<b>ciao</b> 😀" to Allegato.Testo("<b>ciao</b> 😀"),
            "javascript:alert(1)" to Allegato.Testo("javascript:alert(1)"),
        )) assertEquals(atteso, testoOLink(testo))
        for ((testo, titolo) in listOf("uova" to "Uova", "La spesa di sabato: latte" to "spesa", "x".repeat(300) + " https://a.it" to "T")) println("ESPLORA $titolo -> ${testoOLink(testo, titolo)}")
    }

    @Test
    fun `esplora i PDF veri tagliati restano leggibili`() {
        val cartella = File("/tmp/filo-pdf-3574")
        cartella.listFiles().orEmpty().filter { it.name.endsWith(".pdf") && !it.name.startsWith("taglio-") }.sorted().forEach { pdf ->
            for (r in listOf(1..1, 2..3)) {
                val esito = runCatching { File(cartella, "taglio-${r.first}-${r.last}-${pdf.name}").outputStream().use { a -> conIByte(pdf) { tagliaPdf(it, r, a) } } }
                println("ESPLORA ${pdf.name} $r ${esito.exceptionOrNull() ?: "ok"}")
            }
        }
    }

    @Test
    fun `esplora RTF`() {
        val da = File.createTempFile("a", ".rtf")
        val a = File.createTempFile("a", ".txt")
        fun leggi(s: String): String { da.writeText(s, Charsets.ISO_8859_1); rtfInTesto(da, a); return a.readText() }
        println("ESPLORA rtf1 " + leggi("{\\rtf1\\ansi\\ansicpg1252{\\fonttbl{\\f0 Arial;}}{\\*\\generator x;}\\f0 Perch\\'e9 no? \\u8364?100\\par\\b grassetto\\b0  fine}"))
        println("ESPLORA rtf2 " + leggi("{\\rtf1\\ansi e\\_mail\\~ora \\{a\\} {\\field{\\*\\fldinst HYPERLINK \"http://a.it\"}{\\fldrslt il sito}}\\par}"))
        println("ESPLORA rtf3 " + leggi("{\\rtf1 tronco \\'"))
        val prima = System.nanoTime()
        println("ESPLORA rtf4 " + leggi("{\\rtf1 ciao {\\pict\\bin999999999 x} dopo}") + " in ms " + (System.nanoTime() - prima) / 1_000_000)
    }
}
