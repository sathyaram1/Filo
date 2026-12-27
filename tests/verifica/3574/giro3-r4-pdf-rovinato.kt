package red.filo.app.aree.condividere

import java.nio.ByteBuffer
import kotlin.concurrent.thread
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Giro3PdfRovinatoTest {
    /** Un PDF con l'indice sbagliato e in mezzo [pezzo], una riga per oggetto, molte volte. */
    private fun conInMezzo(quanti: Int, pezzo: (Int) -> String): ByteArray {
        val tanti = (100..quanti + 100).joinToString("", transform = pezzo)
        return String(PdfDiProva.antico(), Charsets.ISO_8859_1).replace(Regex("startxref\n\\d+"), "startxref\n7").replace("xref\n0 25", tanti + "xref\n0 25").toByteArray(Charsets.ISO_8859_1)
    }

    private fun siLeggePresto(quale: String, byte: ByteArray) {
        val inizio = System.nanoTime()
        val lettura = thread(isDaemon = true) { runCatching { DocumentoPdf(ByteBuffer.wrap(byte)).protetto } }
        lettura.join(2_000)
        val inTempo = !lettura.isAlive
        lettura.join(120_000)
        val ms = (System.nanoTime() - inizio) / 1_000_000
        println("PROVA $quale: ${byte.size / 1000} kB in $ms ms")
        assertTrue("$quale: ${byte.size / 1000} kB letti in $ms ms", inTempo)
    }

    @Test
    fun `r4 un PDF rovinato con molti flussi senza fine si legge presto`() = siLeggePresto("flussi senza fine", conInMezzo(40_000) { "$it 0 obj<<>>stream\n" })

    /** Con dieci volte gli oggetti la memoria finisce, e la prova si porterebbe via anche le altre. */
    @Test
    fun `r4 un PDF rovinato con molte stringhe aperte non riempie la memoria`() {
        fun usati() = Runtime.getRuntime().let { r -> repeat(3) { System.gc() }; (r.totalMemory() - r.freeMemory()) / 1_000_000 }
        val byte = conInMezzo(5_000) { "$it 0 obj<\n" }
        val prima = usati()
        val documento = DocumentoPdf(ByteBuffer.wrap(byte))
        val occupa = usati() - prima
        println("PROVA stringhe aperte: ${byte.size / 1000} kB, $occupa MB in memoria")
        assertFalse(documento.protetto)
        assertTrue("un PDF di ${byte.size / 1000} kB occupa $occupa MB", occupa < 30)
    }

    /** Il confronto: altrettanti oggetti scritti giusti. */
    @Test
    fun `r4 un PDF con l'indice rovinato e gli oggetti giusti si legge presto`() = siLeggePresto("oggetti giusti", conInMezzo(50_000) { "$it 0 obj<<>>\nendobj\n" })
}
