package red.filo.app.aree.file

import java.io.File as FileDelDisco
import org.junit.Test

class UsaEGettaPdfTest {
    @Test
    fun veri() {
        val cartella = FileDelDisco("/tmp/claude-0/-home-user/fd9479c3-c507-5f21-b2e0-cb397bddddc0/scratchpad/pdf")
        val altri = listOf("documento-con-testo.pdf", "documento-scansionato.pdf").map { FileDelDisco("/tmp/filo-lavori/1/tests/fixtures/documenti/$it") }
        for (f in cartella.listFiles()!!.filter { it.isFile } + altri) {
            val t = System.nanoTime()
            val testo = runCatching { f.inputStream().use { primeRighe(f.name, "", it) } }
            println("VERO ${f.name} ${(System.nanoTime() - t) / 1_000_000} ms: ${testo.getOrNull()?.take(700) ?: testo}")
        }
    }
}
