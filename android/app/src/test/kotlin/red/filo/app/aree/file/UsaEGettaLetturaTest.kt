package red.filo.app.aree.file

import java.io.File as FileDelDisco
import java.util.Random
import kotlin.concurrent.thread
import org.junit.Test

class UsaEGettaLetturaTest {
    private val cartella = FileDelDisco("/tmp/claude-0/-home-user-Filo/2c8aa4c4-781b-577e-8dc9-92c71a45070f/scratchpad")
    private val fuori = StringBuilder()
    private fun tipo(f: FileDelDisco) = if (f.extension == "pdf") "application/pdf" else "application/octet-stream"
    private fun leggi(nome: String, byte: ByteArray, tipo: String) = runCatching { primeRighe(nome, tipo, byte.inputStream()) }

    /** Quanto ci mette, o «oltre»: il filo resta a girare da solo. */
    private fun tempo(cosa: String, limite: Long = 40_000, fa: () -> Unit) {
        val inizio = System.nanoTime()
        val t = thread(isDaemon = true) { try { fa() } catch (e: Throwable) { synchronized(fuori) { fuori.append("   lancia ${e.javaClass.simpleName}\n") } } }
        t.join(limite)
        synchronized(fuori) { fuori.append("TEMPO $cosa: ${if (t.isAlive) "OLTRE " else ""}${(System.nanoTime() - inizio) / 1_000_000} ms\n") }
    }

    @Test
    fun esplora() {
        val veri = FileDelDisco(cartella, "pdf").walk().filter { it.isFile && it.extension in setOf("pdf", "docx", "odt", "xlsx", "rtf", "html", "csv") } +
            listOf(FileDelDisco("/mnt/skills/examples/theme-factory/theme-showcase.pdf"), FileDelDisco("/usr/lib/libreoffice/share/xpdfimport/xpdfimport_err.pdf"))
        for (f in veri) fuori.append("== ${f.parentFile.name}/${f.name}: ${leggi(f.name, f.readBytes(), tipo(f))}\n")

        val caso = Random(5)
        var strani = HashMap<String, Int>()
        var lento = 0L to ""
        for (f in veri.filter { it.extension == "pdf" && it.length() < 60_000 }) {
            val byte = f.readBytes()
            repeat(1500) { giro ->
                val rotto = byte.copyOf(if (giro % 3 == 0) maxOf(1, caso.nextInt(byte.size)) else byte.size)
                repeat(1 + caso.nextInt(12)) { rotto[caso.nextInt(rotto.size)] = caso.nextInt(256).toByte() }
                val t = System.nanoTime()
                try { primeRighe("a.pdf", "application/pdf", rotto.inputStream()) } catch (e: Throwable) { strani.merge(e.javaClass.simpleName, 1, Int::plus) }
                (System.nanoTime() - t).let { if (it > lento.first) lento = it to "${f.name} giro $giro" }
            }
        }
        fuori.append("FUZZ $strani; il più lento ${lento.first / 1_000_000} ms ${lento.second}\n")

        val mezzo = 512 * 1024
        tempo("html con <style aperti") { primeRighe("a.html", "text/html", "<style ".repeat(mezzo / 7).toByteArray().inputStream()) }
        tempo("html con < aperti") { primeRighe("a.html", "text/html", "<".repeat(mezzo).toByteArray().inputStream()) }
        tempo("rtf di graffe") { primeRighe("a.rtf", "application/rtf", "{\\*".repeat(mezzo / 3).toByteArray().inputStream()) }
        tempo("pdf di graffe") { primeRighe("a.pdf", "application/pdf", ("%PDF-1.4\n" + "<<".repeat(4_000_000)).toByteArray().inputStream()) }
        tempo("pdf obj") { primeRighe("a.pdf", "application/pdf", ("%PDF-1.4\n" + (1..400_000).joinToString("\n") { "$it 0 obj" }).toByteArray().inputStream()) }
        tempo("pdf di zeri 20 MB") { primeRighe("a.pdf", "application/pdf", ByteArray(20 shl 20).also { "%PDF-1.4\n".toByteArray().copyInto(it) }.inputStream()) }
        FileDelDisco(cartella, "lettura.txt").writeText(fuori.toString())
    }
}
