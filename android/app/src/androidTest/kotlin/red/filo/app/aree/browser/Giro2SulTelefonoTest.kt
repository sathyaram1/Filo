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
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import java.io.File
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
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.servizi

private const val CIMA = "<meta name=viewport content='width=device-width'><style>button,a,input,select{display:block;font-size:24px;margin:24px;padding:12px}</style>"

private fun foto(): ByteArray = ByteArrayOutputStream().also { su ->
    val b = Bitmap.createBitmap(800, 600, Bitmap.Config.ARGB_8888)
    for (x in 0 until 800 step 4) for (y in 0 until 600 step 4) {
        val c = Color.rgb((x * 255 / 800), (y * 255 / 600), ((x * y) % 255))
        for (i in 0 until 4) for (j in 0 until 4) b.setPixel(x + i, y + j, c)
    }
    b.compress(Bitmap.CompressFormat.JPEG, 80, su)
}.toByteArray()

/** Verifica di #3582, giro 2: esplorazione. */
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
            "/accesso" -> html("<title>Accesso</title>$CIMA<form action=/codice><input id=utente name=utente autocomplete=username><input id=parola type=password name=parola autocomplete=current-password><button id=entra>Entra</button></form>")
            "/codice" -> html("<title>Il codice</title>$CIMA<p>Scrivi il codice della tua app</p><input id=otp name=otp>")
            "/cerca" -> html("<title>Cerca ricambi</title>$CIMA<form action=/annuncio><input id=nome name=q></form>")
            "/annuncio" -> html("<title>Bilocale in centro</title>$CIMA" + (1..100).joinToString("") { "<p>Paragrafo $it, con la balconata sul cortile e due stanze.</p>" })
            "/ricevuta" -> html("<title>Ordini</title>$CIMA<button id=apri onclick=\"window.open(URL.createObjectURL(new Blob(['<title>Ricevuta</title><h1>Ricevuta 42</h1>'],{type:'text/html'})))\">Ricevuta</button>" +
                "<a id=qui>Ricevuta qui</a><script>qui.href=URL.createObjectURL(new Blob(['<title>Ricevuta</title><h1>Ricevuta 43</h1>'],{type:'text/html'}))</script>")
            "/salta" -> html("<title>Regalo</title>$CIMA<a id=via href='intent://127.0.0.1:$porta/annuncio#Intent;scheme=http;end'>Vedi</a>")
            "/scelta" -> html("<title>Scelta</title>$CIMA<select id=scelta><option>Uno</option><option>Due</option><option>Tre</option></select>")
            "/sw" -> html("<title>Con servizio</title>$CIMA<p>Notizie</p>")
            "/sw.js" -> "text/javascript" to "self.addEventListener('install',function(){self.skipWaiting()});self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim())});self.addEventListener('fetch',function(e){e.respondWith(fetch(e.request))})".toByteArray()
            "/modulo" -> html("<title>Iscrizione mensa</title>$CIMA<form><input id=nome name=nome></form>" + (1..60).joinToString("") { "<p>Riga $it</p>" })
            "/cose" -> html("<title>Le cose</title>$CIMA<a id=link href=/annuncio>Il bilocale</a><img id=foto src=/foto.jpg width=300 height=200><a id=file href=/manuale.pdf>Il manuale</a><input type=file id=allega><button id=grande onclick='document.documentElement.requestFullscreen()'>Grande</button><a id=manca href='http://non-esiste-davvero.invalid/x'>Altrove</a>")
            "/foto.jpg" -> "image/jpeg" to foto()
            "/manuale.pdf" -> "application/pdf" to ByteArray(300_000) { 65 }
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

    private fun toccaTesto(testo: String) {
        aspetta("«$testo» sullo schermo") { nodi().any { it.text?.toString() == testo } }
        val r = Rect().also { nodi().first { it.text?.toString() == testo }.getBoundsInScreen(it) }
        dito(r.exactCenterX(), r.exactCenterY())
    }

    private fun salvate() = runBlocking { servizi.archivio.pagine().ultime(100).first() }
    private fun aMeta() = runBlocking { servizi.archivio.pagine().aMeta().first() }.map { "${it.titolo} ${it.indirizzo}" }
    private fun aperte() = sulPrimo { pagine.aperte.value.values.toList() }

    private fun vai(dove: String, incognito: Boolean = false): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove", incognito) }
        aspetta("$dove si vede") { p.come.value.run { disegnata && quanto == null } }
        return p
    }

    private fun js(p: Pagina, script: String): String? = sulPrimo { p.vista.value }?.let { js(it, script) }
    private fun js(vista: WebView, script: String): String? {
        val fatto = CountDownLatch(1)
        var risposta: String? = null
        sulPrimo { vista.evaluateJavascript(script) { risposta = it; fatto.countDown() } }
        fatto.await(10, TimeUnit.SECONDS)
        return risposta
    }

    private fun dove(vista: WebView, id: String): Pair<Float, Float> {
        val d = JSONArray(js(vista, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerWidth]})()"))
        return sulPrimo {
            val angolo = IntArray(2).also(vista::getLocationOnScreen)
            val scala = vista.width / d.getDouble(2)
            (angolo[0] + d.getDouble(0) * scala).toFloat() to (angolo[1] + d.getDouble(1) * scala).toFloat()
        }
    }

    private fun evento(giu: Long, azione: Int, x: Float, y: Float) =
        MotionEvent.obtain(giu, SystemClock.uptimeMillis(), azione, x, y, 0).apply { source = InputDevice.SOURCE_TOUCHSCREEN }.let { telefono.uiAutomation.injectInputEvent(it, true) }

    private fun dito(x: Float, y: Float, fermo: Long = 60, aX: Float = x, aY: Float = y, lascia: Boolean = true) {
        val giu = SystemClock.uptimeMillis()
        evento(giu, MotionEvent.ACTION_DOWN, x, y)
        SystemClock.sleep(fermo)
        if (aX != x || aY != y) for (i in 1..20) { evento(giu, MotionEvent.ACTION_MOVE, x + (aX - x) * i / 20, y + (aY - y) * i / 20); SystemClock.sleep(20) }
        if (lascia) evento(giu, MotionEvent.ACTION_UP, aX, aY)
        SystemClock.sleep(60)
    }

    private fun tocca(p: Pagina, id: String) = sulPrimo { p.vista.value!! }.let { dove(it, id) }.let { (x, y) -> dito(x, y) }

    // --- Le password del telefono ---

    @Test
    fun a_lePasswordDelTelefono() {
        val prima = shell("settings get secure autofill_service").trim()
        shell("settings put secure autofill_service red.filo.prova/.ServizioPassword")
        try {
            fun righe() = shell("logcat -d -s FiloProvaPassword").lines().count { "chiesto" in it }
            shell("logcat -c")
            SystemClock.sleep(1_500)
            val p = vai("/accesso")
            tocca(p, "utente")
            SystemClock.sleep(2_500)
            tocca(p, "parola")
            SystemClock.sleep(3_000)
            val conFilo = righe()
            val attiva = sulPrimo { p.vista.value!!.context.getSystemService(android.view.autofill.AutofillManager::class.java)?.isEnabled }

            // Il confronto: una vista qualunque nata con l'attività davanti.
            sulPrimo { servizi.navigazione.allaBase() }
            SystemClock.sleep(1_000)
            lateinit var nuda: WebView
            val arrivata = CountDownLatch(1)
            filo.onActivity { a ->
                nuda = WebView(a)
                nuda.settings.javaScriptEnabled = true
                nuda.webViewClient = object : WebViewClient() { override fun onPageFinished(v: WebView, u: String) = arrivata.countDown() }
                a.addContentView(nuda, FrameLayout.LayoutParams(-1, -1))
                nuda.loadUrl("$sito/accesso")
            }
            arrivata.await(10, TimeUnit.SECONDS)
            SystemClock.sleep(1_000)
            shell("logcat -c")
            dove(nuda, "utente").let { (x, y) -> dito(x, y) }
            SystemClock.sleep(2_500)
            dove(nuda, "parola").let { (x, y) -> dito(x, y) }
            SystemClock.sleep(3_000)
            val conUnaNuda = righe()
            assertTrue("ESITO password del telefono: in Filo chieste $conFilo volte (attiva $attiva), in una vista qualunque $conUnaNuda", conFilo > 0 || conUnaNuda == 0)
            assertTrue("INFO password: nemmeno il confronto le chiede (Filo $conFilo, attiva $attiva)", conUnaNuda > 0)
        } finally {
            if (prima == "null") shell("settings delete secure autofill_service") else shell("settings put secure autofill_service $prima")
        }
    }

    // --- Un modulo inviato col tasto della tastiera ---

    @Test
    fun b_inviatoDallaTastieraNonEAMeta() {
        val p = vai("/cerca")
        tocca(p, "nome")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("caldaia")
        SystemClock.sleep(11_000)
        telefono.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
        aspetta("inviato") { p.indirizzo.startsWith("$sito/annuncio") }
        SystemClock.sleep(3_000)
        assertEquals("ESITO dopo l'invio dalla tastiera, a metà (chieste $chieste)", emptyList<String>(), aMeta())
    }

    @Test
    fun c_unDocumentoCreatoDalSito() {
        val p = vai("/ricevuta")
        tocca(p, "apri")
        SystemClock.sleep(3_000)
        val figlia = aperte().find { it !== p }
        val primo = "in una finestra: ${com()} testo=${figlia?.let { js(it, "document.body&&document.body.innerText") }} schermo=${aSchermo()}"
        sulPrimo { figlia?.let(pagine::esci) }
        SystemClock.sleep(1_000)
        tocca(p, "qui")
        SystemClock.sleep(3_000)
        val secondo = "qui: ${com()} testo=${js(p, "document.body.innerText")} schermo=${aSchermo()}"
        assertTrue("ESITO $primo ||| $secondo", "Ricevuta 42" in primo && "Ricevuta 43" in secondo)
    }

    @Test
    fun d_lIncognitoELaPubblicita() {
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

    @Test
    fun e_dallIncognitoNonSiEsce() {
        val p = vai("/salta", incognito = true)
        tocca(p, "via")
        SystemClock.sleep(4_000)
        val normali = aperte().filter { !it.incognito }.map { it.indirizzo }
        assertEquals("ESITO aperte fuori dall'incognito, salvate ${salvate().map { it.indirizzo }}", emptyList<String>(), normali)
    }

    @Test
    fun f_unaSceltaDaUnElenco() {
        val p = vai("/scelta")
        tocca(p, "scelta")
        toccaTesto("Due")
        aspetta("scelto") { js(p, "scelta.value") == "\"Due\"" }
        aspetta("è a metà") { sulPrimo { p.aMeta } }
    }

    // --- Andare a prendere un codice in un'altra app ---

    @Test
    fun g_cosaDiceAndroidAChiVaDietro() {
        shell("logcat -c")
        shell("am start -W -n red.filo.prova/.AttivitaDiProva")
        SystemClock.sleep(3_000)
        shell("am start -W -a android.settings.SETTINGS")
        SystemClock.sleep(75_000)
        val detto = shell("logcat -d -s FiloProvaMemoria").lines().filter { "memoria" in it }
        shell("am force-stop com.android.settings")
        shell("am force-stop red.filo.prova")
        fail("INFO memoria: $detto")
    }

    @Test
    fun h_tornandoConIlCodiceLaPaginaEDovEra() {
        val p = vai("/accesso")
        tocca(p, "utente")
        telefono.sendStringSync("rosa")
        tocca(p, "entra")
        aspetta("chiede il codice") { p.indirizzo.startsWith("$sito/codice") && p.come.value.quanto == null }
        SystemClock.sleep(2_000)
        shell("am start -W -n red.filo.prova/.AttivitaDiProva")
        aspetta("Filo è dietro") { sulPrimo { !p.davanti } }
        sulPrimo { app.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) }
        SystemClock.sleep(5_000)
        val resta = p in aperte()
        shell("am force-stop red.filo.prova")
        shell("am start -W -n red.filo.app/.AttivitaPrincipale")
        SystemClock.sleep(3_000)
        assertTrue("ESITO il codice: aperta=$resta, chiesta ${chieste.count { it.startsWith("GET /codice") }} volte, ${com()}", resta && chieste.count { it.startsWith("GET /codice") } == 1)
    }

    @Test
    fun i_ilBloccoConUnServizioDelSito() {
        val file = File(File(app.filesDir, "liste_da_fermare").apply { mkdirs() }, "${Domini.numero(LISTE[0])}")
        Domini(listOf(Domini.numero("localhost"))).scrivi(file)
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, true) }
        try {
            val p = vai("/sw")
            SystemClock.sleep(3_000)
            js(p, "fetch('http://localhost:$porta/prima.js',{mode:'no-cors'})")
            SystemClock.sleep(1_500)
            assertEquals("ESITO senza servizio passa", 0, chieste.count { "/prima.js" in it })
            js(p, "navigator.serviceWorker.register('/sw.js')")
            aspetta("il servizio") { js(p, "navigator.serviceWorker.controller?1:0") == "1" }
            js(p, "fetch('http://localhost:$porta/dopo.js',{mode:'no-cors'})")
            SystemClock.sleep(2_000)
            assertEquals("ESITO col servizio la pubblicità passa", 0, chieste.count { "/dopo.js" in it })
        } finally {
            runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
            file.delete()
        }
    }

    // --- I gesti ---

    @Test
    fun l_tirataGiuRicaricaERimette() {
        val p = vai("/modulo")
        tocca(p, "nome")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        SystemClock.sleep(2_500)
        shell("input keyevent 4")
        SystemClock.sleep(1_000)
        val (x, y) = sulPrimo { p.vista.value!!.let { v -> IntArray(2).also(v::getLocationOnScreen).let { it[0] + v.width / 2f to it[1] + v.height * 0.45f } } }
        dito(x, y, aY = y + 900)
        aspetta("ricaricata") { chieste.count { it.startsWith("GET /modulo") } == 2 }
        aspetta("il testo torna") { js(p, "document.getElementById('nome').value") == "\"emma\"" }
    }

    @Test
    fun m_pressioneLungaETrascinamento() {
        val p = vai("/cose")
        val vista = sulPrimo { p.vista.value!! }
        var (x, y) = dove(vista, "link")
        dito(x, y, fermo = 900)
        aspetta("il menu del link") { aSchermo().containsAll(listOf("Apri", "Copia", "Condividi", "Chiedi a Filo")) }
        val delLink = aSchermo()
        assertTrue("ESITO $delLink", "Salva" !in delLink)
        shell("input keyevent 4")
        SystemClock.sleep(700)

        dove(vista, "foto").let { (a, b) -> dito(a, b, fermo = 900) }
        aspetta("il menu della foto") { aSchermo().containsAll(listOf("Apri", "Salva", "Chiedi a Filo")) }
        toccaTesto("Salva")
        aspetta("salvata", 30) { pagine.scarichi.avvisi(false).value.any { "foto" in it.testo && "Apri" in it.testo } }

        dove(vista, "foto").let { (a, b) -> dito(a, b, fermo = 900) }
        toccaTesto("Chiedi a Filo")
        aspetta("la foto nella barra") { sulPrimo { servizi.bozza.contenuto.value.allegati.any { it is Allegato.Immagine } } }
        sulPrimo { servizi.bozza.prendiTutto() }
        SystemClock.sleep(700)
        shell("input keyevent 4")
        SystemClock.sleep(700)

        val alto = sulPrimo { vista.rootView.height }
        dove(vista, "link").let { x = it.first; y = it.second }
        dito(x, y, fermo = 900, aX = x, aY = alto - 160f)
        aspetta("il link nella barra") { sulPrimo { servizi.bozza.contenuto.value.allegati.any { it is Allegato.Link } } }
        sulPrimo { servizi.bozza.prendiTutto() }
        assertEquals("ESITO il rilascio non ha aperto niente", "$sito/cose", p.indirizzo)
    }

    @Test
    fun n_unFileSiScaricaESiRitrova() {
        val p = vai("/cose")
        tocca(p, "file")
        aspetta("arrivato", 40) { pagine.scarichi.avvisi(false).value.any { it.testo.startsWith("manuale") && "· Apri" in it.testo } }
        assertEquals("$sito/cose", p.indirizzo)
        aspetta("si legge") { aSchermo().any { "manuale" in it && "Apri" in it } }
        aspetta("nel filo") { runBlocking { servizi.filo.cerca("manuale", 5) }.isNotEmpty() }
    }

    @Test
    fun o_allegaERinuncia() {
        val p = vai("/cose")
        for (volta in 1..2) {
            tocca(p, "allega")
            aspetta("la scelta del telefono, volta $volta") { telefono.uiAutomation.rootInActiveWindow?.packageName?.toString().let { it != null && it != "red.filo.app" } }
            SystemClock.sleep(700)
            for (i in 1..4) {
                if (telefono.uiAutomation.rootInActiveWindow?.packageName == "red.filo.app") break
                shell("input keyevent 4")
                SystemClock.sleep(1_200)
            }
            aspetta("tornati, volta $volta") { sulPrimo { p.davanti } && !pagine.allegati.aspetta }
        }
        assertEquals("ESITO chieste", 1, chieste.count { it.startsWith("GET /cose") })
    }

    @Test
    fun p_schermoIntero() {
        val p = vai("/cose")
        tocca(p, "grande")
        aspetta("tutto schermo") { p.schermoIntero.value != null }
        aspetta("lo dice") { aSchermo().any { "Indietro per uscire" in it } }
        val detto = aSchermo().first { "Indietro per uscire" in it }
        assertTrue("ESITO $detto", "127.0.0.1" in detto)
        shell("input keyevent 4")
        aspetta("uscito") { p.schermoIntero.value == null && js(p, "document.fullscreenElement?1:0") == "0" }
        assertEquals("ESITO la pagina resta", "$sito/cose", p.indirizzo)
        assertTrue(sulPrimo { p.davanti })
    }

    @Test
    fun q_unSitoCheNonEsisteESiTorna() {
        val p = vai("/cose")
        tocca(p, "manca")
        aspetta("lo dice", 40) { p.come.value.errore != null }
        SystemClock.sleep(1_000)
        val visto = aSchermo()
        assertTrue("ESITO errore ${p.come.value} $visto", p.come.value.errore is Errore.NonEsiste && visto.any { "Non trovo non-esiste-davvero.invalid" in it })
        shell("input keyevent 4")
        aspetta("tornata") { p.come.value.run { errore == null && indirizzo == "$sito/cose" && quanto == null } }
        aspetta("si legge") { js(p, "document.title") == "\"Le cose\"" }
    }

    @Test
    fun r_senzaReteEPoiTorna() {
        try {
            shell("svc wifi disable"); shell("svc data disable")
            aspetta("senza rete", 30) { !app.ceRete() }
            val p = sulPrimo { pagine.apri("https://example.com/") }
            aspetta("lo dice", 40) { p.come.value.errore is Errore.SenzaRete }
            shell("svc wifi enable"); shell("svc data enable")
            aspetta("riprova da sé", 60) { p.come.value.run { errore !is Errore.SenzaRete && (errore != null || disegnata) } }
        } finally {
            shell("svc wifi enable"); shell("svc data enable")
            SystemClock.sleep(3_000)
        }
    }

    @Test
    fun s_unLinkDaUnAltraAppETornaLi() {
        val nome = ComponentName(app.packageName, "red.filo.app.aree.browser.AttivitaLink")
        app.packageManager.setComponentEnabledSetting(nome, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
        try {
            shell("am start -W -n red.filo.prova/.AttivitaDiProva")
            aspetta("l'altra app") { telefono.uiAutomation.rootInActiveWindow?.packageName == "red.filo.prova" }
            shell("am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d $sito/annuncio -n red.filo.app/.aree.browser.AttivitaLink")
            aspetta("la pagina") { aperte().any { it.indirizzo == "$sito/annuncio" && it.come.value.disegnata && it.davanti } }
            SystemClock.sleep(1_500)
            shell("input keyevent 4")
            aspetta("si torna nell'altra app") { telefono.uiAutomation.rootInActiveWindow?.packageName == "red.filo.prova" }
        } finally {
            shell("am force-stop red.filo.prova")
            app.packageManager.setComponentEnabledSetting(nome, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, PackageManager.DONT_KILL_APP)
        }
    }

    @Test
    fun t_cercaNellaPagina() {
        val p = vai("/annuncio")
        sulPrimo { p.comandi().first { it.testo == "Cerca nella pagina" }.alTocco() }
        SystemClock.sleep(1_500)
        telefono.sendStringSync("balconata")
        aspetta("trovate") { (p.come.value.trovati?.quanti ?: 0) == 100 }
        aspetta("si legge") { aSchermo().any { it == "1 di 100" } }
        shell("input keyevent 4"); SystemClock.sleep(600); shell("input keyevent 4")
        aspetta("si chiude") { p.come.value.trovati == null }
        assertTrue("ESITO la pagina resta davanti", sulPrimo { p.davanti })
    }
}
