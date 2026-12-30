package red.filo.app.aree.browser

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Application
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.KeyEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.CookieManager
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

private const val T6 = "<meta name=viewport content='width=device-width'><style>body{margin:0}button,a,input{display:block;font-size:24px;margin:24px;padding:12px}</style>"

private val PAGINE6 = mapOf(
    "/annuncio" to "<title>Bilocale in centro</title>$T6<p>Un annuncio</p>",
    "/estratti" to "<title>Estratti</title>$T6<form method=post action='/estratto.csv'><input type=hidden name=mese value=11><button id=dammi>Scarica estratto</button></form>",
    "/scrivi" to "<title>Accesso</title>$T6<p>scritto</p><script>document.cookie='segno=1;max-age=99999';localStorage.segno='1'</script>",
    "/leggi" to "<title>Area personale</title>$T6<p id=chi></p><script>document.getElementById('chi').textContent=(document.cookie.indexOf('segno=1')>=0?'biscotto ':'')+(localStorage.segno?'deposito':'')</script>",
    "/video" to "<title>Video</title>$T6<div id=v style='height:200px;background:#360'>video</div><button id=intero onclick=\"document.getElementById('v').requestFullscreen()\">Intero</button>",
    "/premi" to "<title>Premi</title>$T6<a id=link href='/annuncio'>Vai al bilocale</a><img id=foto width=200 height=120 src='/foto.svg'><p id=testo style='font-size:28px;margin:24px'>Balconata grandissima</p>",
)

private const val FOTO6 = "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='120'><rect width='200' height='120' fill='red'/></svg>"

@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class Giro6SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val pagine = Browser.di(servizi).pagine
    private val chieste = CopyOnWriteArrayList<String>()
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
                            val righe = it.getInputStream().bufferedReader().run { generateSequence { readLine()?.takeIf(String::isNotEmpty) }.toList() }
                            chieste += righe[0].substringBeforeLast(' ') + if (righe.any { r -> "segno=1" in r }) " riconosciuto" else " nuovo"
                            val dove = righe[0].split(' ')[1].substringBefore('?')
                            val uscita = it.getOutputStream()
                            fun manda(tipo: String, corpo: String, inPiu: String = "") {
                                val byte = corpo.toByteArray()
                                uscita.write("HTTP/1.1 200 OK\r\nContent-Type: $tipo\r\n${inPiu}Content-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray())
                                uscita.write(byte)
                            }
                            when {
                                dove == "/estratto.csv" && righe[0].startsWith("POST") -> manda("text/csv", "saldo,12", "Content-Disposition: attachment; filename=\"estratto.csv\"\r\n")
                                dove == "/foto.svg" -> manda("image/svg+xml", FOTO6)
                                else -> {
                                    if (dove == "/leggi") Thread.sleep(800)
                                    manda("text/html; charset=utf-8", PAGINE6[dove] ?: "<h1>Entra</h1>")
                                }
                            }
                            uscita.flush()
                        }
                    }
                }
            }
        }
        telefono.uiAutomation.serviceInfo = telefono.uiAutomation.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS }
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
        filo = ActivityScenario.launch(AttivitaPrincipale::class.java)
    }

    @After
    fun chiudi() {
        sulPrimo { servizi.navigazione.allaBase(); pagine.chiudiLIncognito(); pagine.aperte.value.values.forEach(pagine::scorda) }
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

    private fun Pagina.pronta() = come.value.run { disegnata && quanto == null }
    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(telefono.uiAutomation.executeShellCommand(comando)).use { String(it.readBytes()) }
    private fun indietro() = shell("input keyevent ${KeyEvent.KEYCODE_BACK}")

    private fun aspetta(cosa: String, secondi: Int = 20, vero: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + secondi * 1000
        while (!vero()) {
            check(SystemClock.elapsedRealtime() < fine) { "$cosa: non è successo" }
            SystemClock.sleep(50)
        }
    }

    private fun entro(secondi: Int, vero: () -> Boolean) = runCatching { aspetta("", secondi, vero) }.isSuccess

    private fun vai(dove: String, su: String = sito): Pagina {
        val p = sulPrimo { pagine.apri("$su$dove") }
        aspetta("$dove si vede") { p.pronta() }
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

    private fun punto(p: Pagina, id: String): Pair<Int, Int> {
        val dove = JSONArray(js(p, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+Math.min(r.width/2,90),r.top+r.height/2,innerWidth]})()"))
        return sulPrimo {
            val vista = p.vista.value!!
            val angolo = IntArray(2).also(vista::getLocationOnScreen)
            val scala = vista.width / dove.getDouble(2)
            (angolo[0] + dove.getDouble(0) * scala).toInt() to (angolo[1] + dove.getDouble(1) * scala).toInt()
        }
    }

    private fun tocca(p: Pagina, id: String) = punto(p, id).let { (x, y) -> shell("input tap $x $y"); SystemClock.sleep(150) }
    private fun premi(p: Pagina, id: String) = punto(p, id).let { (x, y) -> shell("input swipe $x $y $x $y 1200"); SystemClock.sleep(1_500) }

    private fun testi(): List<String> {
        val tutti = mutableListOf<String>()
        // Android tiene da parte la schermata di prima: un menu già chiuso si leggerebbe ancora.
        if (android.os.Build.VERSION.SDK_INT >= 34) telefono.uiAutomation.clearCache()
        fun giu(n: AccessibilityNodeInfo?) { n ?: return; n.text?.let { tutti += it.toString() }; n.contentDescription?.let { tutti += it.toString() }; for (i in 0 until n.childCount) giu(n.getChild(i)) }
        telefono.uiAutomation.windows.forEach { giu(it.root) }
        return tutti
    }

    private fun dimentica(su: String, conLaPortaDelSito: Boolean = true) {
        vai("/scrivi", su)
        sulPrimo { servizi.navigazione.allaBase() }
        val p = vai("/leggi", su)
        val prima = js(p, "document.getElementById('chi').textContent")
        sulPrimo { p.comandi().first { it.testo == "Dimentica questo sito" }.alTocco() }
        aspetta("chiede prima") { p.avvisi.value.any { it.risposte.isNotEmpty() } }
        sulPrimo { p.avvisi.value.first { it.risposte.isNotEmpty() }.risposte.first().alTocco() }
        SystemClock.sleep(6_000)
        val nella = js(p, "document.getElementById('chi').textContent")
        val ora = js(p, "document.cookie+' '+localStorage.segno")
        val biscotti = sulPrimo { CookieManager.getInstance().getCookie("$su/leggi") }
        val altraVolta = vai("/leggi?poi", su).let { js(it, "document.getElementById('chi').textContent") }
        val detto = "$su prima=$prima ricaricata=$nella ora=$ora biscotti=$biscotti poi=$altraVolta chieste=${chieste.filter { "/leggi" in it }} " +
            "intera=${WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)} ${WebViewCompat.getCurrentWebViewPackage(app)?.versionName}"
        assertTrue(detto, prima == "\"biscotto deposito\"" && nella == "\"\"" && altraVolta == "\"\"")
    }

    @Test
    fun b11_dimenticaUnIndirizzoNumerico() = dimentica(sito)

    @Test
    fun b11_dimenticaUnNomeSolo() = dimentica("http://localhost:${server.localPort}")

    @Test
    fun b11_dimenticaUnSitoColNome() = dimentica("http://www.prova.localhost:${server.localPort}")

    @Test
    fun b13_dalloSchermoInteroSiEsceConIndietro() {
        val prima = shell("settings get secure immersive_mode_confirmations").trim()
        shell("settings put secure immersive_mode_confirmations confirmed")
        val p = vai("/video")
        tocca(p, "intero")
        aspetta("intero") { p.schermoIntero.value != null }
        SystemClock.sleep(2_000)
        val sopra = testi()
        val finestre = telefono.uiAutomation.windows.map { "${it.title}/${it.type}/${it.isFocused}" }
        indietro()
        val primo = entro(5) { p.schermoIntero.value == null }
        if (!primo) indietro()
        val secondo = entro(5) { p.schermoIntero.value == null }
        assertTrue("primo=$primo secondo=$secondo conferma=$prima davanti=${sulPrimo { p.davanti }} testi=$sopra finestre=$finestre dopo=${testi()}", primo && sulPrimo { p.davanti })
    }

    @Test
    fun b15_ilMenuDelLinkSiChiudeConIndietro() {
        val p = vai("/premi")
        premi(p, "link")
        assertTrue("${testi()}", "Chiedi a Filo" in testi())
        indietro()
        SystemClock.sleep(1_500)
        val dopoUno = "Chiedi a Filo" in testi()
        if (dopoUno) { indietro(); SystemClock.sleep(1_500) }
        assertFalse("ancora aperto. davanti=${sulPrimo { p.davanti }} dopo due=${"Chiedi a Filo" in testi()} ${testi()}", dopoUno)
        assertTrue(sulPrimo { p.davanti })
        premi(p, "foto")
        assertTrue("foto dopo: ${testi()}", testi().any { "Salva" in it })
    }

    @Test
    fun b15_laFoto() {
        val p = vai("/premi")
        premi(p, "foto")
        assertTrue("${testi()}", testi().any { "Salva" in it } && "Chiedi a Filo" in testi())
    }

    @Test
    fun b15_ilTesto() {
        val p = vai("/premi")
        premi(p, "testo")
        val prima = testi()
        val altro = mutableListOf<AccessibilityNodeInfo>()
        telefono.uiAutomation.windows.forEach { altro += it.root?.findAccessibilityNodeInfosByText("More options").orEmpty() }
        val premuto = altro.map { n -> generateSequence(n) { it.parent }.firstOrNull { it.isClickable }?.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
        SystemClock.sleep(2_000)
        assertTrue("subito=$prima premuto=$premuto dietro=${testi()}", "Chiedi a Filo" in prima)
    }

    /** Un estratto conto che il sito dà solo a chi preme il suo tasto. */
    @Test
    fun r3_unFileDatoAChiPremeUnTastoArrivaOLoDice() {
        val p = vai("/estratti")
        tocca(p, "dammi")
        SystemClock.sleep(12_000)
        val detto = sulPrimo { pagine.scarichi.avvisi(false).value.map(Avviso::testo) }
        val file = shell("sh -c cat${'$'}IFS/sdcard/Download/estratto*.csv")
        sulPrimo { pagine.scarichi.avvisi(false).value.forEach { it.alVia() } }
        assertEquals("Filo dice $detto, il file contiene", false, detto.any { it.endsWith("· Apri") } && "Entra" in file)
    }
}
