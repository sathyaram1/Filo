package red.filo.app.aree.qr

import java.io.File
import org.junit.Test

class SondaImmaginiTest {
    private fun leggi(f: File): Luce {
        val b = f.readBytes()
        val testa = String(b, 0, 30, Charsets.ISO_8859_1).split('\n')
        val (l, a) = testa[1].split(' ').map(String::toInt)
        val da = testa[0].length + testa[1].length + testa[2].length + 3
        return Luce(b.copyOfRange(da, da + l * a), l, a)
    }

    @Test
    fun guarda() {
        val dove = File(System.getenv("SONDA")!!)
        val fuori = File(dove.parentFile, "esito-immagini.txt").also { it.writeText("") }
        for (f in dove.listFiles()!!.sorted()) {
            val luce = leggi(f)
            val t0 = System.nanoTime()
            val letti = Lettore.aFondo(luce)
            val t1 = System.nanoTime()
            val cE = letti.isEmpty() && Lettore.ceMaNonSiLegge(luce)
            val t2 = System.nanoTime()
            fuori.appendText("${f.name.padEnd(36)} ${luce.larga}x${luce.alta} letti=${letti.map { it.testo.take(50).replace('\n', '|') }} cE=$cE leggo=${(t1 - t0) / 1_000_000}ms cerco=${(t2 - t1) / 1_000_000}ms\n")
        }
    }
}
