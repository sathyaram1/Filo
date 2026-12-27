package red.filo.app.aree.condividere

import java.nio.ByteBuffer
import kotlin.concurrent.thread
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
        lettura.join(3_000)
        val inTempo = !lettura.isAlive
        lettura.join(120_000)
        val ms = (System.nanoTime() - inizio) / 1_000_000
        println("PROVA $quale: ${byte.size / 1000} kB in $ms ms")
        assertTrue("$quale: ${byte.size / 1000} kB letti in $ms ms", inTempo)
    }

    @Test
    fun `r4 un PDF rovinato con molti flussi senza fine si legge presto`() = siLeggePresto("flussi senza fine", conInMezzo(40_000) { "$it 0 obj<<>>stream\n" })

    @Test
    fun `r4 un PDF rovinato con molte stringhe aperte si legge presto`() = siLeggePresto("stringhe aperte", conInMezzo(120_000) { "$it 0 obj<\n" })

    /** Il confronto: lo stesso numero di oggetti scritti giusti. */
    @Test
    fun `r4 un PDF con l'indice rovinato e gli oggetti giusti si legge presto`() = siLeggePresto("oggetti giusti", conInMezzo { "$it 0 obj<<>>\nendobj\n" })

    private companion object {
        const val OGGETTI = 40_000
    }
}
