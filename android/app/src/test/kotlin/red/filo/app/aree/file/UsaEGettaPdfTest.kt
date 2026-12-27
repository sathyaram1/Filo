package red.filo.app.aree.file

import java.io.File
import org.junit.Test

class UsaEGettaPdfTest {
    @Test
    fun leggi() {
        for (f in File("/tmp/claude-0/-home-user/fd9479c3-c507-5f21-b2e0-cb397bddddc0/scratchpad/skia").listFiles()!!.filter { it.extension == "pdf" }) {
            println("LETTO ${f.name}: " + testoDelPdf(f.readBytes(), 2000)?.replace("\n", "|"))
        }
    }
}
