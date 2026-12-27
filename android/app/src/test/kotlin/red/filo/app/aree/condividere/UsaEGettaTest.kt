package red.filo.app.aree.condividere

import java.io.File
import org.junit.Test

class UsaEGettaTest {
    @Test
    fun taglia() {
        val qui = File("/tmp/claude-0/-home-user/95caebef-3559-5110-99a2-05b77200ae71/scratchpad/pdf")
        val esiti = qui.listFiles { f -> f.name.startsWith("da-") }!!.sorted().map { f ->
            f.name + " " + runCatching { File(qui, "fatto-" + f.name).outputStream().use { o -> conIByte(f) { tagliaPdf(it, 2..4, o) } }; "ok" }.getOrElse { it.toString() }
        }
        File(qui, "esiti.txt").writeText(esiti.joinToString("\n"))
    }
}
