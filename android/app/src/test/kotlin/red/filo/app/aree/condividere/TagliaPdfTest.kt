package red.filo.app.aree.condividere

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Un PDF di cinque pagine, con le ultime tre in un gruppo che dà loro il carattere, e in ogni pagina un link alla prima. */
internal object PdfDiProva {
    private fun oggetti(): List<Pair<Int, String>> = buildList {
        add(1 to "<</Type/Catalog/Pages 2 0 R>>")
        add(2 to "<</Type/Pages/Count 5/Kids[10 0 R 11 0 R 4 0 R]/MediaBox[0 0 300 400]/Resources<</Font<</F1 3 0 R>>>>>>")
        add(3 to "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Nota(una \\) parentesi)>>")
        add(4 to "<</Type/Pages/Parent 2 0 R/Count 3/Kids[12 0 R 13 0 R 14 0 R]/Rotate 90>>")
        for (i in 0..4) add(10 + i to "<</Type/Page/Parent ${if (i < 2) 2 else 4} 0 R/Contents ${20 + i} 0 R/Annots[<</Type/Annot/Subtype/Link/Rect[0 0 9 9]/Dest[10 0 R/Fit]>>]>>")
    }

    private fun contenuto(i: Int) = "BT /F1 24 Tf 40 200 Td (Pagina ${i + 1}) Tj ET"

    /** Com'è scritto da un programma di vent'anni fa. */
    fun antico(): ByteArray = Foglio().apply {
        oggetti().forEach { (n, testo) -> oggetto(n, testo) }
        for (i in 0..4) oggetto(20 + i, "<</Length ${contenuto(i).length}>>\nstream\n${contenuto(i)}\nendstream")
        val indice = fuori.size()
        val righe = (0..24).joinToString("") { n -> dove[n]?.let { "%010d 00000 n \n".format(it) } ?: "0000000000 65535 f \n" }
        scrivi("xref\n0 25\n${righe}trailer\n<</Size 25/Root 1 0 R>>\nstartxref\n$indice\n%%EOF\n")
    }.fuori.toByteArray()

    /** Com'è scritto oggi: gli oggetti stretti in un pacco, e l'indice compresso con la predizione. */
    fun moderno(): ByteArray = Foglio().apply {
        for (i in 0..4) oggetto(20 + i, "<</Length ${contenuto(i).length}>>\nstream\n${contenuto(i)}\nendstream")
        val dentro = oggetti()
        var posto = 0
        val testa = dentro.joinToString(" ") { (n, testo) -> "$n $posto".also { posto += testo.length + 1 } } + " "
        flusso(30, "/Type/ObjStm/N ${dentro.size}/First ${testa.length}", (testa + dentro.joinToString(" ") { it.second }).toByteArray(Charsets.ISO_8859_1))
        val indice = fuori.size()
        val righe = (0..31).map { n ->
            val nelPacco = dentro.indexOfFirst { it.first == n }
            val (tipo, secondo, terzo) = when { n == 31 -> Triple(1, indice, 0); nelPacco >= 0 -> Triple(2, 30, nelPacco); n in dove -> Triple(1, dove.getValue(n), 0); else -> Triple(0, 0, 0) }
            byteArrayOf(tipo.toByte(), (secondo shr 8).toByte(), secondo.toByte(), terzo.toByte())
        }
        val predetto = righe.flatMapIndexed { r, riga -> listOf(2.toByte()) + riga.mapIndexed { c, b -> (b - (righe.getOrNull(r - 1)?.get(c) ?: 0)).toByte() } }
        flusso(31, "/Type/XRef/Size 32/Root 1 0 R/W[1 2 1]/DecodeParms<</Predictor 12/Columns 4>>", predetto.toByteArray())
        scrivi("startxref\n$indice\n%%EOF\n")
    }.fuori.toByteArray()

    /** Si apre senza password, ma è cifrato lo stesso: così escono certi estratti conto. */
    fun protetto(): ByteArray = String(antico(), Charsets.ISO_8859_1).replace("/Root 1 0 R", "/Root 1 0 R/Encrypt 3 0 R").toByteArray(Charsets.ISO_8859_1)

    private class Foglio {
        val fuori = ByteArrayOutputStream()
        val dove = HashMap<Int, Int>()

        init { scrivi("%PDF-1.5\n") }

        fun scrivi(testo: String) = fuori.write(testo.toByteArray(Charsets.ISO_8859_1))
        fun oggetto(n: Int, testo: String) { dove[n] = fuori.size(); scrivi("$n 0 obj\n$testo\nendobj\n") }
        fun flusso(n: Int, voci: String, byte: ByteArray) {
            val stretti = ByteArrayOutputStream().also { DeflaterOutputStream(it, Deflater()).use { d -> d.write(byte) } }.toByteArray()
            dove[n] = fuori.size()
            scrivi("$n 0 obj\n<<$voci/Filter/FlateDecode/Length ${stretti.size}>>\nstream\n")
            fuori.write(stretti)
            scrivi("\nendstream\nendobj\n")
        }
    }
}

class TagliaPdfTest {
    private fun taglia(da: ByteArray, pagine: IntRange) = ByteArrayOutputStream().also { tagliaPdf(ByteBuffer.wrap(da), pagine, it) }.toByteArray()
    private fun testo(byte: ByteArray) = String(byte, Charsets.ISO_8859_1)

    @Test
    fun `del PDF esce solo ciò che serve alle pagine chieste, comunque sia scritto`() {
        val antico = PdfDiProva.antico()
        val rovinato = testo(antico).replace(Regex("startxref\n\\d+"), "startxref\n7").toByteArray(Charsets.ISO_8859_1)
        val conAltroDavanti = "scaricato da una pagina\n".toByteArray() + antico
        val senzaFine = testo(PdfDiProva.moderno()).replace("/Size 32/Root 1 0 R/W[1 2 1]", "/Size 2147483647/Root 1 0 R/W[0 0 0]").toByteArray(Charsets.ISO_8859_1)
        for ((come, byte) in mapOf("antico" to antico, "moderno" to PdfDiProva.moderno(), "indice rovinato" to rovinato, "indice che non finisce" to senzaFine, "altro davanti" to conAltroDavanti)) {
            val tagliato = taglia(byte, 2..3)
            // Il modello le conta: di più o di meno, e dice una pagina per un'altra.
            assertEquals(come, listOf("Pagina 2", "Pagina 3"), Regex("Pagina \\d").findAll(testo(tagliato)).map { it.value }.toList())
            val scritto = testo(tagliato)
            assertEquals("$come: solo due pagine", 2, Regex("/Type /Page\\b").findAll(scritto).count())
            assertEquals("$come: ognuna col carattere che eredita", 1, Regex("/BaseFont /Helvetica").findAll(scritto).count())
            assertEquals("$come: girata solo quella del gruppo girato", 1, Regex("/Rotate 90").findAll(scritto).count())
            assertFalse("$come: il link alla pagina rimasta fuori non la riporta dentro", "Pagina 1" in scritto)
            assertEquals("$come: si ritaglia ancora", listOf("Pagina 3"), Regex("Pagina \\d").findAll(testo(taglia(tagliato, 2..2))).map { it.value }.toList())
        }
    }

    @Test
    fun `ciò che non si sa tagliare lo si dice, invece di mandare un file rotto`() {
        val pagineInMeno = 4..9
        val inTondo = testo(PdfDiProva.antico()).replace("Kids[12 0 R", "Kids[ 4 0 R").toByteArray(Charsets.ISO_8859_1)
        for ((byte, pagine) in listOf(PdfDiProva.antico() to pagineInMeno, PdfDiProva.protetto() to 1..1, inTondo to 1..5, "%PDF-1.4 niente".toByteArray() to 1..1, "%PDF-<<<<[[[[".toByteArray() to 1..1)) {
            assertTrue(runCatching { taglia(byte, pagine) }.exceptionOrNull() is PdfIncomprensibile)
        }
    }
}
