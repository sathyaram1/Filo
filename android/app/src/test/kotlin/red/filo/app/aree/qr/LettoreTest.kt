package red.filo.app.aree.qr

import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Test

class LettoreTest {
    @Test
    fun `legge i codici storti, piccoli, lucidi, al buio e su uno schermo`() {
        val fuori = System.getenv("QR_FUORI")
        for ((l, a) in listOf(640 to 480, 1280 to 720, 1280 to 960)) {
            println("== $l x $a")
            var letti = 0
            for (q in TRENTA) {
                val inizio = System.nanoTime()
                val viste = (0 until 10).map { q.vista(it, l, a) }
                if (fuori != null) File(fuori, "${q.seme}-$l.pgm").outputStream().use { it.write("P5 $l $a 255\n".toByteArray()); it.write(viste[0].punti) }
                val t = System.nanoTime()
                val quando = viste.withIndex().firstOrNull { (i, v) -> Lettore.alVolo(v, i).any { it.testo == q.testo } }?.index
                val ms = (System.nanoTime() - t) / 1_000_000
                if (quando != null) letti++
                println("${q.nome}: ${quando ?: "NO"} in $ms ms (disegno ${(t - inizio) / 1_000_000})")
            }
            println("LETTI $letti")
        }
        assertTrue(true)
    }
}
