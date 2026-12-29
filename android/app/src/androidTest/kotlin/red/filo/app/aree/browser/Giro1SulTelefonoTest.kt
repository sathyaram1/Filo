package red.filo.app.aree.browser

import android.app.Application
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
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
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

private const val CAPO = "<meta name=viewport content='width=device-width'><style>button,a,input,select{display:block;font-size:24px;margin:24px;padding:12px}</style>"

/** Verifica di #3582, giro 1. */
@RunWith(AndroidJUnit4::class)
class Giro1SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val servizi = ApplicationProvider.getApplicationContext<Application>().servizi
    private val pagine = Browser.di(servizi).pagine
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val sito = "http://127.0.0.1:${server.localPort}"
    private val banca = "http://localhost:${server.localPort}"
    private lateinit var filo: ActivityScenario<AttivitaPrincipale>

    private val corpi = mapOf(
        "/banca" to "<title>La banca</title>$CAPO<p id=vera>La banca vera</p>",
        "/trappola" to "<title>Premio</title>$CAPO<button id=apri onclick=\"var w=window.open('$banca/banca');setTimeout(function(){w.location='about:blank';setTimeout(function(){w.document.write('<title>Accedi</title><h1 id=falsa>Accesso alla banca: scrivi la password</h1>');w.document.close()},700)},2500)\">Ritira</button>",
        "/uno" to "<title>Inizio</title>$CAPO<a id=vai href='/due'>Al modulo</a>",
        "/due" to "<title>Iscrizione</title>$CAPO<input id=nome name=nome><input id=spunta type=checkbox name=ok><select id=classe name=classe><option>Prima scelta</option><option>Seconda scelta</option></select>",
        "/posta" to "<title>Contatti</title>$CAPO<a id=scrivi href='mailto:info@scuola.it?subject=Iscrizione'>Scrivici</a>",
        "/accesso" to "<title>Accesso</title>$CAPO<form><input id=utente name=username autocomplete=username><input id=chiave name=password type=password autocomplete=current-password><button>Entra</button></form>",
    )

    @Before
    fun apri() {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val chi = runCatching { server.accept() }.getOrNull() ?: return@thread
                thread(isDaemon = true) {
                    runCatching {
                        chi.use {
                            val righe = it.getInputStream().bufferedReader().run { generateSequence { readLine()?.takeIf(String::isNotEmpty) }.toList() }
                            val corpo = corpi[righe[0].split(' ')[1].substringBefore('?')]
                            val byte = corpo.orEmpty().toByteArray()
                            it.getOutputStream().run {
                                write("HTTP/1.1 ${if (corpo == null) "404 Not Found" else "200 OK"}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray())
                                write(byte)
                                flush()
                            }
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
        sulPrimo { servizi.bozza.prendiTutto(); servizi.navigazione.allaBase(); pagine.chiudiLIncognito(); pagine.aperte.value.values.forEach(pagine::scorda) }
        runBlocking { salvate().forEach { pagine.ricordo.togli(it.id) } }
        filo.close()
        server.close()
        telefono.setInTouchMode(true)
    }

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    private fun aspetta(cosa: String, secondi: Int = 30, vero: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + secondi * 1000
        while (!vero()) {
            check(SystemClock.elapsedRealtime() < fine) { "$cosa: non è successo in $secondi secondi. Aperte: ${sulPrimo { pagine.aperte.value.values.map { p -> "${p.come.value} ${p.avvisi.value.map(Avviso::testo)}" } }}" }
            SystemClock.sleep(50)
        }
    }

    private fun salvate() = runBlocking { servizi.archivio.pagine().ultime(100).first() }
    private fun aperte() = sulPrimo { pagine.aperte.value.values.toList() }

    private fun vai(dove: String): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove", false) }
        aspetta("$dove si vede") { p.come.value.run { disegnata && quanto == null } }
        return p
    }

    private fun js(v: WebView, script: String): String? {
        val fatto = CountDownLatch(1)
        var risposta: String? = null
        sulPrimo { v.evaluateJavascript(script) { risposta = it; fatto.countDown() } }
        assertTrue("la pagina risponde", fatto.await(10, TimeUnit.SECONDS))
        return risposta
    }

    private fun tocca(v: WebView, id: String) {
        val dove = JSONArray(js(v, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerWidth]})()"))
        val (x, y) = sulPrimo {
            val angolo = IntArray(2).also(v::getLocationOnScreen)
            val scala = v.width / dove.getDouble(2)
            (angolo[0] + dove.getDouble(0) * scala).toFloat() to (angolo[1] + dove.getDouble(1) * scala).toFloat()
        }
        val giu = SystemClock.uptimeMillis()
        for (azione in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            val evento = MotionEvent.obtain(giu, SystemClock.uptimeMillis(), azione, x, y, 0).apply { source = InputDevice.SOURCE_TOUCHSCREEN }
            telefono.uiAutomation.injectInputEvent(evento, true)
            evento.recycle()
            SystemClock.sleep(60)
        }
    }

    private fun vista(p: Pagina) = sulPrimo { p.vista.value!! }
    private fun guscio(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(telefono.uiAutomation.executeShellCommand(comando)).bufferedReader().use { it.readText() }

    @Test
    fun r1UnaFinestraRiempitaDaUnAltroSitoNonMostraLIndirizzoDellaBanca() {
        val p = vai("/trappola")
        tocca(vista(p), "apri")
        aspetta("la banca vera") { aperte().any { it.indirizzo == "$banca/banca" && it.come.value.disegnata } }
        val finestra = aperte().single { it !== p }
        aspetta("la pagina falsa al suo posto") { js(vista(finestra), "document.getElementById('falsa') ? 1 : 0") == "1" }
        SystemClock.sleep(1_500)
        assertFalse("il testo è di un altro sito, e la barra dice ${finestra.come.value}", "localhost" in finestra.indirizzo)
    }

    @Test
    fun r2UnModuloAMetaLasciatoConIndietroSiRitrova() {
        val p = vai("/uno")
        tocca(vista(p), "vai")
        aspetta("il modulo") { p.indirizzo == "$sito/due" && p.come.value.run { disegnata && quanto == null } }
        tocca(vista(p), "nome")
        aspetta("il campo è scelto") { js(vista(p), "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        aspetta("salvato mentre si scrive") { salvate().any { runBlocking { servizi.archivio.pagine().campi(it.id) }?.campi.orEmpty().contains("emma") } }
        tocca(vista(p), "spunta")
        SystemClock.sleep(300)
        assertTrue(sulPrimo { p.indietro() })
        aspetta("tornata indietro") { p.indirizzo == "$sito/uno" }
        SystemClock.sleep(2_500)
        val conIlTesto = salvate().filter { runBlocking { servizi.archivio.pagine().campi(it.id) }?.campi.orEmpty().contains("emma") }
        assertEquals("ciò che si era scritto si ritrova", listOf("$sito/due"), conIlTesto.map { it.indirizzo })
    }

    @Test
    fun r3LePasswordDelTelefonoSiPropongonoSottoIlCampo() {
        val nostro = telefono.context.packageName
        val prima = guscio("settings get secure autofill_service").trim()
        guscio("settings put secure autofill_service $nostro/red.filo.app.aree.browser.PasswordDelTelefonoFinto")
        try {
            SystemClock.sleep(2_000)
            // Il confronto: la stessa pagina in una vista nata dall'attività.
            var altra: WebView? = null
            filo.onActivity { attivita ->
                altra = WebView(attivita).apply {
                    webViewClient = WebViewClient()
                    settings.javaScriptEnabled = true
                    loadUrl("$sito/accesso")
                }
                (attivita.window.decorView as ViewGroup).addView(altra, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1200))
            }
            aspetta("la pagina di confronto") { js(altra!!, "document.getElementById('chiave') && document.readyState") == "\"complete\"" }
            SystemClock.sleep(1_000)
            guscio("logcat -c")
            tocca(altra!!, "chiave")
            SystemClock.sleep(4_000)
            val confronto = "chieste" in guscio("logcat -d -s FiloPasswordProva")
            sulPrimo { (altra!!.parent as ViewGroup).removeView(altra); altra!!.destroy() }

            val p = vai("/accesso")
            SystemClock.sleep(1_000)
            guscio("logcat -c")
            tocca(vista(p), "chiave")
            SystemClock.sleep(4_000)
            val inFilo = "chieste" in guscio("logcat -d -s FiloPasswordProva")
            assertEquals("Android chiede le password: vista di confronto, vista di Filo", true to true, confronto to inFilo)
        } finally {
            guscio(if (prima == "null" || prima.isEmpty()) "settings delete secure autofill_service" else "settings put secure autofill_service $prima")
        }
    }

    @Test
    fun r4UnIndirizzoDiPostaConLOggettoSiApreAlPrimoTocco() {
        val poste = telefono.addMonitor(IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("mailto"); addCategory(Intent.CATEGORY_BROWSABLE) }, Instrumentation.ActivityResult(0, null), true)
        try {
            val p = vai("/posta")
            tocca(vista(p), "scrivi")
            aspetta("qualcosa succede") { poste.hits > 0 || p.avvisi.value.any { it.chi == Pagina.ALTRA_APP } }
            assertNull("l'ha toccato l'utente", p.avvisi.value.find { it.chi == Pagina.ALTRA_APP }?.testo)
            assertEquals(1, poste.hits)
        } finally {
            telefono.removeMonitor(poste)
        }
    }

    @Test
    fun r5CercatoInIncognitoNonRestaNellaBarraNeFraLeFrasiAMeta() {
        assertTrue(sulPrimo { pagine.incognitoSiPuo })
        val frase = "regalo per la coinquilina"
        sulPrimo {
            servizi.bozza.scrivi(frase)
            Browser.di(servizi).mosse.scrivendo(frase, null) {}.first { it.riga.testo == "Cerca sul web" }.riga.menu!!.voci.first { it.testo == "Cerca in incognito" }.alTocco()
        }
        aspetta("l'incognito") { aperte().any { it.incognito } }
        SystemClock.sleep(1_500)
        assertEquals("nella barra di sempre", "", sulPrimo { servizi.bozza.contenuto.value.testo })
    }

    @Test
    fun r6LaTendinaDiUnModuloSiApre() {
        val p = vai("/due")
        tocca(vista(p), "classe")
        aspetta("le voci della tendina") {
            telefono.uiAutomation.windows.isNotEmpty() || true
            telefono.uiAutomation.rootInActiveWindow?.findAccessibilityNodeInfosByText("Seconda scelta").orEmpty().isNotEmpty()
        }
    }
}
