package red.filo.app.aree.browser

import android.app.Application
import android.content.ComponentCallbacks2
import android.content.ComponentName
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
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
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.servizi

private const val CIMA = "<meta name=viewport content='width=device-width'><style>button,a,input{display:block;font-size:24px;margin:24px;padding:12px}</style>"

private fun foto(): ByteArray = ByteArrayOutputStream().also { su ->
    val b = Bitmap.createBitmap(800, 600, Bitmap.Config.ARGB_8888)
    for (x in 0 until 800) for (y in 0 until 600) b.setPixel(x, y, Color.rgb(x * 255 / 800, y * 255 / 600, x * y % 255))
    b.compress(Bitmap.CompressFormat.JPEG, 80, su)
}.toByteArray()

/**
 * Verifica di #3582, giro 2: ciò che dipende da Android, provato sul telefono finto. Per rifarla: questo file fra le prove del
 * browser in androidTest; per r7 giro2-telefono-app-finta.kt in android/prova, con la sua `activity` esportata nel manifesto.
 */
@RunWith(AndroidJUnit4::class)
class Giro2SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val pagine = Browser.di(servizi).pagine
    private val chieste = CopyOnWriteArrayList<String>()
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val porta = server.localPort
    private val sito = "http://127.0.0.1:$porta"
    private lateinit var filo: ActivityScenario<AttivitaPrincipale>

    private fun corpo(via: String): Pair<String, ByteArray>? {
        fun html(s: String) = "text/html; charset=utf-8" to s.toByteArray()
        return when (via) {
            "/accesso" -> html("<title>Accesso</title>$CIMA<form action=/codice><input id=utente name=utente><button id=entra>Entra</button></form>")
            "/codice" -> html("<title>Il codice</title>$CIMA<p>Scrivi il codice della tua app</p><input id=otp name=otp>")
            "/prenota" -> html("<title>Prenotazione visita</title>$CIMA<form action=/annuncio><input id=nome name=nome></form>")
            "/annuncio" -> html("<title>Bilocale in centro</title>$CIMA" + (1..100).joinToString("") { "<p>Paragrafo $it, con la balconata sul cortile e due stanze.</p>" })
            "/ricevuta" -> html("<title>Ordini</title>$CIMA<button id=apri onclick=\"window.open(URL.createObjectURL(new Blob(['<title>Ricevuta</title><h1>Ricevuta 42</h1>'],{type:'text/html'})))\">Ricevuta</button>")
            "/salta" -> html("<title>Regalo</title>$CIMA<a id=via href='intent://127.0.0.1:$porta/annuncio#Intent;scheme=http;end'>Vedi</a>")
            "/cose" -> html("<title>Le cose</title>$CIMA<a id=link href=/annuncio>Il bilocale</a><img id=foto src=/foto.jpg width=300 height=200><a id=file href=/manuale.pdf>Il manuale</a><a id=altro href=/bolletta.pdf>La bolletta</a>")
            "/foto.jpg" -> "image/jpeg" to foto()
            "/manuale.pdf", "/bolletta.pdf" -> "application/pdf" to ByteArray(300_000) { 65 }
            else -> null
        }
    }

    @Before
    fun apri() {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val chi = runCatching { server.accept() }.getOrNull() ?: return@thread
                thread(isDaemon = true) {
                    runCatching {
                        chi.use {
                            val righe = it.getInputStream().bufferedReader().run { generateSequence { readLine()?.takeIf(String::isNotEmpty) }.toList() }
                            chieste += righe[0]
                            val dato = corpo(righe[0].split(' ')[1].substringBefore('?'))
                            val byte = dato?.second ?: ByteArray(0)
                            it.getOutputStream().run {
                                write("HTTP/1.1 ${if (dato == null) "404 Not Found" else "200 OK"}\r\nContent-Type: ${dato?.first ?: "text/plain"}\r\nContent-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray())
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
        sulPrimo { servizi.navigazione.allaBase(); pagine.chiudiLIncognito(); pagine.aperte.value.values.forEach(pagine::scorda) }
        sulPrimo { pagine.scarichi.avvisi(false).value.forEach { it.alVia() } }
        runBlocking { salvate().forEach { pagine.ricordo.togli(it.id) } }
        runCatching { filo.close() }
        server.close()
        telefono.setInTouchMode(true)
    }

    private fun shell(comando: String): String = ParcelFileDescriptor.AutoCloseInputStream(telefono.uiAutomation.executeShellCommand(comando)).bufferedReader().use { it.readText() }

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    private fun com() = sulPrimo { pagine.aperte.value.values.map { p -> "${p.come.value} ${p.avvisi.value.map(Avviso::testo)}" } }

    private fun aspetta(cosa: String, secondi: Int = 20, vero: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + secondi * 1000
        while (!vero()) {
            check(SystemClock.elapsedRealtime() < fine) { "ESITO $cosa: non è successo. Aperte: ${com()} | schermo: ${aSchermo()} | chieste: $chieste" }
            SystemClock.sleep(50)
        }
    }

    private fun nodi(): List<AccessibilityNodeInfo> {
        val tutti = mutableListOf<AccessibilityNodeInfo>()
        fun giu(n: AccessibilityNodeInfo?) { if (n == null || tutti.size > 400) return; tutti += n; for (i in 0 until n.childCount) giu(n.getChild(i)) }
        giu(telefono.uiAutomation.rootInActiveWindow)
        return tutti
    }

    private fun aSchermo() = runCatching { nodi().mapNotNull { (it.text ?: it.contentDescription)?.toString()?.take(80) } }.getOrDefault(emptyList())
    private fun chiEDavanti() = telefono.uiAutomation.rootInActiveWindow?.packageName?.toString()

    private fun salvate() = runBlocking { servizi.archivio.pagine().ultime(100).first() }
    private fun aperte() = sulPrimo { pagine.aperte.value.values.toList() }

    private fun vai(dove: String, incognito: Boolean = false): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove", incognito) }
        aspetta("$dove si vede") { p.come.value.run { disegnata && quanto == null } }
        return p
    }

    private fun js(vista: WebView, script: String): String? {
        val fatto = CountDownLatch(1)
        var risposta: String? = null
        sulPrimo { vista.evaluateJavascript(script) { risposta = it; fatto.countDown() } }
        fatto.await(10, TimeUnit.SECONDS)
        return risposta
    }

    private fun dove(p: Pagina, id: String): Pair<Float, Float> {
        val vista = sulPrimo { p.vista.value!! }
        val d = JSONArray(js(vista, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerWidth]})()"))
        return sulPrimo {
            val angolo = IntArray(2).also(vista::getLocationOnScreen)
            val scala = vista.width / d.getDouble(2)
            (angolo[0] + d.getDouble(0) * scala).toFloat() to (angolo[1] + d.getDouble(1) * scala).toFloat()
        }
    }

    private fun evento(giu: Long, azione: Int, x: Float, y: Float) =
        MotionEvent.obtain(giu, SystemClock.uptimeMillis(), azione, x, y, 0).apply { source = InputDevice.SOURCE_TOUCHSCREEN }.let { telefono.uiAutomation.injectInputEvent(it, true) }

    private fun dito(x: Float, y: Float, fermo: Long = 60, aX: Float = x, aY: Float = y) {
        val giu = SystemClock.uptimeMillis()
        evento(giu, MotionEvent.ACTION_DOWN, x, y)
        SystemClock.sleep(fermo)
        if (aX != x || aY != y) for (i in 1..30) { evento(giu, MotionEvent.ACTION_MOVE, x + (aX - x) * i / 30, y + (aY - y) * i / 30); SystemClock.sleep(20) }
        evento(giu, MotionEvent.ACTION_UP, aX, aY)
        SystemClock.sleep(60)
    }

    private fun tocca(p: Pagina, id: String) = dove(p, id).let { (x, y) -> dito(x, y) }

    @Test
    fun r2_unModuloInviatoDallaTastieraNonRestaAMeta() {
        val p = vai("/prenota")
        tocca(p, "nome")
        aspetta("scelto") { js(p.vista.value!!, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("rosa")
        SystemClock.sleep(11_000)
        telefono.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
        aspetta("inviato") { p.indirizzo.startsWith("$sito/annuncio") && p.come.value.quanto == null }
        SystemClock.sleep(3_000)
        sulPrimo { servizi.navigazione.allaBase() }
        SystemClock.sleep(1_000)
        sulPrimo { servizi.bozza.apriLaTastiera() }
        SystemClock.sleep(2_500)
        val visto = aSchermo()
        assertTrue("ESITO toccando la barra: $visto", visto.none { "a metà" in it })
    }

    @Test
    fun r4_unDocumentoCreatoDalSitoSiApreOLoDice() {
        val p = vai("/ricevuta")
        val prima = aSchermo()
        tocca(p, "apri")
        SystemClock.sleep(4_000)
        assertTrue("ESITO prima $prima, dopo il tocco ${aSchermo()} ${com()}", aSchermo() != prima)
    }

    @Test
    fun r1_dallIncognitoNonSiEsceConUnLink() {
        val p = vai("/salta", incognito = true)
        tocca(p, "via")
        SystemClock.sleep(4_000)
        assertEquals("ESITO fra le pagine salvate", emptyList<String>(), salvate().map { it.indirizzo })
    }

    @Test
    fun r6_laPubblicitaLasciataInIncognitoNonResta() {
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, true) }
        try {
            val p = vai("/annuncio", incognito = true)
            sulPrimo { p.comandi().first { it.testo == "Lascia passare la pubblicità qui" }.alTocco() }
            SystemClock.sleep(1_000)
            sulPrimo { pagine.chiudiLIncognito() }
            SystemClock.sleep(1_000)
            assertEquals("ESITO dopo l'incognito, fra le impostazioni", emptySet<String>(), pagine.siti.conPubblicita())
        } finally {
            pagine.siti.lasciaPassare("127.0.0.1", false)
        }
    }

    /** Il telefono dice che la memoria manca mentre si sta nell'altra app: la pagina che si è appena lasciata è quella in cui si torna. */
    @Test
    fun r8_tornandoColCodiceLaPaginaEDovEra() {
        val p = vai("/codice")
        SystemClock.sleep(1_500)
        shell("am start -W -n red.filo.prova/.AttivitaDiProva")
        aspetta("Filo è dietro") { sulPrimo { !p.davanti } }
        sulPrimo { app.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) }
        SystemClock.sleep(5_000)
        shell("am force-stop red.filo.prova")
        shell("am start -W -n red.filo.app/.AttivitaPrincipale")
        SystemClock.sleep(3_000)
        assertEquals("ESITO volte che la pagina del codice è stata caricata", 1, chieste.count { it.startsWith("GET /codice") })
    }

    @Test
    fun r3_ilSecondoFileSiVedeScendere() {
        val p = vai("/cose")
        tocca(p, "file")
        aspetta("il primo si legge", 40) { aSchermo().any { "manuale" in it && "· Apri" in it } }
        SystemClock.sleep(1_000)
        tocca(p, "altro")
        aspetta("il secondo è arrivato", 40) { pagine.scarichi.avvisi(false).value.any { "bolletta" in it.testo && "· Apri" in it.testo } }
        SystemClock.sleep(1_500)
        val visto = aSchermo().filter { ".pdf" in it }
        assertTrue("ESITO sulla riga si legge $visto", visto.any { "bolletta" in it })
    }

    @Test
    fun trascinatoSullaBarra() {
        val p = vai("/cose")
        val barra = Rect()
        val chi = nodi().filter { it.text?.toString()?.contains("127.0.0.1") == true || it.isEditable }
        chi.last().getBoundsInScreen(barra)
        val (x, y) = dove(p, "link")
        dito(x, y, fermo = 900, aX = barra.exactCenterX(), aY = barra.exactCenterY())
        SystemClock.sleep(2_000)
        val primo = sulPrimo { servizi.bozza.contenuto.value.allegati.toString() }
        val schermo = aSchermo()
        sulPrimo { servizi.bozza.prendiTutto() }
        SystemClock.sleep(700)
        val (a, b) = dove(p, "foto")
        dito(a, b, fermo = 1_500, aX = barra.exactCenterX(), aY = barra.exactCenterY())
        SystemClock.sleep(3_000)
        val secondo = sulPrimo { servizi.bozza.contenuto.value.allegati }
        sulPrimo { servizi.bozza.prendiTutto() }
        assertTrue("ESITO barra $barra da $x,$y: link=$primo foto=$secondo schermo=$schermo poi=${aSchermo()} dove=${p.indirizzo}", "Link" in primo && secondo.any { it is Allegato.Immagine })
    }

    private fun daUnAltraApp(aParte: Boolean) {
        val nome = ComponentName(app.packageName, "red.filo.app.aree.browser.AttivitaLink")
        app.packageManager.setComponentEnabledSetting(nome, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
        try {
            shell("am start -W -n red.filo.prova/.ApreUnLink --es link $sito/annuncio --ez aparte $aParte")
            aspetta("la pagina") { aperte().any { it.indirizzo == "$sito/annuncio" && it.come.value.disegnata && it.davanti } }
            SystemClock.sleep(2_000)
            shell("input keyevent 4")
            SystemClock.sleep(3_000)
            assertEquals("ESITO dopo Indietro, a parte=$aParte: schermo ${aSchermo()}", "red.filo.prova", chiEDavanti())
        } finally {
            shell("am force-stop red.filo.prova")
            app.packageManager.setComponentEnabledSetting(nome, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, PackageManager.DONT_KILL_APP)
        }
    }

    @Test fun indietroTornaNellAltraApp() = daUnAltraApp(aParte = false)
    @Test fun indietroTornaNellAltraAppCheApreAParte() = daUnAltraApp(aParte = true)
}
