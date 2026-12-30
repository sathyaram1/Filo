// Sul telefono finto: si copia in android/app/src/androidTest/kotlin/red/filo/app/aree/browser/Giro6SulTelefonoTest.kt e si
// lancia android.yml sul ramo. Provato lì (corsa 52725357606): r3 e r4 rossi.
package red.filo.app.aree.browser

import android.app.Application
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

private const val T6 = "<meta name=viewport content='width=device-width'><style>body{margin:0}button{display:block;font-size:24px;margin:24px;padding:12px}</style>"

private val PAGINE6 = mapOf(
    "/estratti" to "<title>Estratti</title>$T6<form method=post action='/estratto.csv'><input type=hidden name=mese value=11><button id=dammi>Scarica estratto</button></form>",
    "/entra" to "<title>Accesso</title>$T6<p>entrato</p><script>document.cookie='segno=1;max-age=99999';localStorage.segno='1'</script>",
    "/area" to "<title>Area personale</title>$T6<p id=chi></p><script>document.getElementById('chi').textContent=(document.cookie.indexOf('segno=1')>=0||localStorage.segno)?'ti riconosco':'chi sei'</script>",
)

@RunWith(AndroidJUnit4::class)
class Giro6SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val servizi = ApplicationProvider.getApplicationContext<Application>().servizi
    private val pagine = Browser.di(servizi).pagine
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val sito = "http://127.0.0.1:${server.localPort}"
    private lateinit var filo: ActivityScenario<AttivitaPrincipale>

    @Before
    fun apri() {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val chi = runCatching { server.accept() }.getOrNull() ?: return@thread
                thread(isDaemon = true) {
                    runCatching {
                        chi.use {
                            val prima = it.getInputStream().bufferedReader().run { generateSequence { readLine()?.takeIf(String::isNotEmpty) }.toList() }[0]
                            val dove = prima.split(' ')[1].substringBefore('?')
                            val file = dove == "/estratto.csv" && prima.startsWith("POST")
                            val corpo = (if (file) "saldo,12" else PAGINE6[dove] ?: "<h1>Entra</h1>").toByteArray()
                            val tipo = if (file) "text/csv\r\nContent-Disposition: attachment; filename=\"estratto.csv\"" else "text/html; charset=utf-8"
                            it.getOutputStream().run { write("HTTP/1.1 200 OK\r\nContent-Type: $tipo\r\nContent-Length: ${corpo.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(corpo); flush() }
                        }
                    }
                }
            }
        }
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
        filo = ActivityScenario.launch(AttivitaPrincipale::class.java)
    }

    @After
    fun chiudi() {
        sulPrimo { servizi.navigazione.allaBase(); pagine.aperte.value.values.forEach(pagine::scorda) }
        runBlocking { servizi.archivio.pagine().ultime(200).first().forEach { pagine.ricordo.togli(it.id) } }
        filo.close()
        server.close()
        telefono.setInTouchMode(true)
    }

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(telefono.uiAutomation.executeShellCommand(comando)).use { String(it.readBytes()) }

    private fun aspetta(cosa: String, vero: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + 20_000
        while (!vero()) { check(SystemClock.elapsedRealtime() < fine) { "$cosa: non è successo" }; SystemClock.sleep(50) }
    }

    private fun vai(dove: String): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove") }
        aspetta("$dove si vede") { p.come.value.run { disegnata && quanto == null } }
        SystemClock.sleep(700)
        return p
    }

    private fun js(p: Pagina, script: String): String? {
        val fatto = CountDownLatch(1)
        var risposta: String? = "nessuna risposta"
        sulPrimo { p.vista.value?.evaluateJavascript(script) { risposta = it; fatto.countDown() } ?: fatto.countDown() }
        fatto.await(8, TimeUnit.SECONDS)
        return risposta
    }

    private fun tocca(p: Pagina, id: String) {
        val dove = JSONArray(js(p, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerWidth]})()"))
        val (x, y) = sulPrimo {
            val vista = p.vista.value!!
            val angolo = IntArray(2).also(vista::getLocationOnScreen)
            val scala = vista.width / dove.getDouble(2)
            (angolo[0] + dove.getDouble(0) * scala).toInt() to (angolo[1] + dove.getDouble(1) * scala).toInt()
        }
        shell("input tap $x $y")
    }

    /** Un estratto conto che il sito dà solo a chi preme il suo tasto: o arriva quello, o Filo dice che non può. */
    @Test
    fun r3_unFileDatoAChiPremeUnTastoArrivaOLoDice() {
        tocca(vai("/estratti"), "dammi")
        SystemClock.sleep(12_000)
        val detto = sulPrimo { pagine.scarichi.avvisi(false).value.map(Avviso::testo) }
        val file = shell("sh -c cat${'$'}IFS/sdcard/Download/estratto*.csv")
        sulPrimo { pagine.scarichi.avvisi(false).value.forEach { it.alVia() } }
        assertFalse("Filo dice $detto, e il file contiene «$file»", detto.any { it.endsWith("· Apri") } && "Entra" in file)
    }

    @Test
    fun r4_unSitoDimenticatoNonRiconoscePiu() {
        vai("/entra")
        sulPrimo { servizi.navigazione.allaBase() }
        val p = vai("/area")
        assertEquals("\"ti riconosco\"", js(p, "document.getElementById('chi').textContent"))
        sulPrimo { p.comandi().first { it.testo == "Dimentica questo sito" }.alTocco() }
        aspetta("chiede prima") { p.avvisi.value.any { it.risposte.isNotEmpty() } }
        sulPrimo { p.avvisi.value.first { it.risposte.isNotEmpty() }.risposte.first().alTocco() }
        SystemClock.sleep(6_000)
        assertEquals("${sulPrimo { p.avvisi.value.map(Avviso::testo) }}", "\"chi sei\"", js(vai("/area?poi"), "document.getElementById('chi').textContent"))
    }
}
