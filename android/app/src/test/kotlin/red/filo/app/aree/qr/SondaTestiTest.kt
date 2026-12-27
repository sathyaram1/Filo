package red.filo.app.aree.qr

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.TimeZone
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class SondaTestiTest {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini()

    @Suppress("DEPRECATION")
    private fun Intent.detto() = "$action data=$dataString type=$type pkg=$`package` extra=${extras?.keySet()?.associateWith { k -> extras!!.get(k).let { v -> if (v is Array<*>) v.toList() else v } }}"

    @Test
    fun guarda() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        app.leAppDiTutti()
        val ora = LocalDateTime.of(2026, 12, 27, 9, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val mosse = Mosse(app, Sguardo()) { ora }
        val cartella = File(System.getenv("SONDA")!!).parentFile!!
        val fuori = File(cartella, "esito-testi.txt").also { it.writeText("") }
        for (grezzo in File(cartella, "testi.txt").readLines().filter { it.isNotBlank() }) {
            val testo = Regex("""\\u([0-9a-fA-F]{4})""").replace(grezzo.replace("\\r", "\r").replace("\\n", "\n")) { it.groupValues[1].toInt(16).toChar().toString() }
            val esito = runCatching {
                val m = mosse.di(testo)
                val fatto = runBlocking { m.fai() }
                val partito = shadowOf(app).nextStartedActivity
                "  RIGA    ${m.frase}\n  EVID    ${m.evidenza}\n  BREVE   ${m.breve}\n  INTERO  ${m.intero.replace("\n", " | ")}\n  COPIA   ${m.copia?.replace("\n", " | ")?.take(200)}\n  TENGO   ${daTenere(testo)?.replace("\n", " | ")?.take(120)}\n  FATTO   $fatto → ${partito?.detto()}"
            }.getOrElse { "  !!! $it" }
            fuori.appendText("${grezzo.take(300)}\n$esito\n\n")
        }
    }
}
