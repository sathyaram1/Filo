package red.filo.app.aree.browser

import android.app.Application
import android.graphics.Bitmap
import android.os.Message
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

private const val CASI = "<title>Ordini</title><meta name=viewport content='width=device-width'><style>*{margin:0}button,a{display:block;font-size:20px;height:60px}</style>" +
    "<script>function f(t){return URL.createObjectURL(new Blob(['<title>Ricevuta</title><h1>Ricevuta 42</h1>'],{type:t}))}</script>" +
    "<button onclick=\"window.open(f('text/html'))\">0</button><button onclick=\"window.open(f('application/pdf'))\">1</button>" +
    "<button onclick=\"var w=window.open('');setTimeout(function(){w.location.href=f('text/html')},300)\">2</button><button onclick=\"location.href=f('text/html')\">3</button>" +
    "<button onclick=\"location.href=f('application/pdf')\">4</button><a id=a target=_blank>5</a><button onclick=\"window.open('data:text/html,ciao')\">6</button><script>document.getElementById('a').href=f('text/html')</script>"

/** Temporanea: cosa dice Android quando un sito apre un documento fatto da lui. */
@RunWith(AndroidJUnit4::class)
class DiagnosiDocumentiTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val servizi = ApplicationProvider.getApplicationContext<Application>().servizi
    private val detto = CopyOnWriteArrayList<String>()

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    private fun ascolta(v: WebView, chi: String) {
        v.settings.javaScriptEnabled = true
        v.settings.setSupportMultipleWindows(true)
        v.settings.javaScriptCanOpenWindowsAutomatically = true
        v.setDownloadListener { url, _, _, tipo, _ -> detto += "$chi download ${url.take(12)} $tipo" }
        v.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(vista: WebView, r: WebResourceRequest): Boolean { detto += "$chi should ${r.url.toString().take(12)} gesto=${r.hasGesture()}"; return false }
            override fun onPageStarted(vista: WebView, u: String?, i: Bitmap?) { detto += "$chi started ${u?.take(12)}" }
            override fun onPageFinished(vista: WebView, u: String?) { detto += "$chi finished ${u?.take(12)} «${vista.title}»" }
        }
        v.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(vista: WebView, d: Boolean, gesto: Boolean, m: Message): Boolean {
                detto += "$chi create gesto=$gesto"
                val figlia = WebView(vista.context).also { ascolta(it, "figlia") }
                (m.obj as WebView.WebViewTransport).webView = figlia
                m.sendToTarget()
                return true
            }
            override fun onCloseWindow(w: WebView) { detto += "$chi close" }
        }
    }

    private fun tocca(v: WebView, quale: Int) {
        val (x, y) = sulPrimo { IntArray(2).also(v::getLocationOnScreen).let { it[0] + 60f to it[1] + (quale * 60 + 30) * v.resources.displayMetrics.density } }
        val giu = SystemClock.uptimeMillis()
        for (azione in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            telefono.uiAutomation.injectInputEvent(MotionEvent.obtain(giu, SystemClock.uptimeMillis(), azione, x, y, 0).apply { source = InputDevice.SOURCE_TOUCHSCREEN }, true)
            SystemClock.sleep(60)
        }
        SystemClock.sleep(2_000)
    }

    @Test
    fun cosaDice() {
        val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            while (!server.isClosed) runCatching {
                server.accept().use { s ->
                    s.getInputStream().bufferedReader().run { while (!readLine().isNullOrEmpty()) Unit }
                    val byte = CASI.toByteArray()
                    s.getOutputStream().run { write("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(byte); flush() }
                }
            }
        }
        val sito = "http://127.0.0.1:${server.localPort}/"
        val filo = ActivityScenario.launch(AttivitaPrincipale::class.java)
        val pagine = Browser.di(servizi).pagine
        for (n in 0..6) {
            val p = sulPrimo { pagine.apri("$sito?$n") }
            SystemClock.sleep(3_000)
            tocca(sulPrimo { p.vista.value!! }, n)
            detto += "FILO $n: ${sulPrimo { pagine.aperte.value.values.map { "${it.come.value.indirizzo.take(30)} ${it.avvisi.value.map(Avviso::testo)}" } }}"
            sulPrimo { servizi.navigazione.allaBase(); pagine.aperte.value.values.forEach(pagine::scorda) }
        }
        lateinit var nuda: WebView
        filo.onActivity { a ->
            nuda = WebView(a).also { ascolta(it, "madre") }
            a.addContentView(nuda, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
        for (n in 0..6) {
            sulPrimo { nuda.loadUrl("$sito?$n") }
            SystemClock.sleep(3_000)
            detto += "NUDA $n:"
            tocca(nuda, n)
        }
        fail("ESITO ${detto.joinToString(" | ")}")
    }
}
