package red.filo.app.aree.browser

import android.app.Application
import android.app.Instrumentation
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.webkit.CookieManager
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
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
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestName
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

private const val TESTA = "<meta name=viewport content='width=device-width'><style>button,a,input{display:block;font-size:24px;margin:24px;padding:12px}</style>"

private val PAGINE = mapOf(
    "/modulo" to "<title>Iscrizione mensa</title>$TESTA<form><input id=nome name=nome><button id=vai type=button>Avanti</button></form>",
    "/annuncio" to "<title>Bilocale in centro</title>$TESTA" + (1..200).joinToString("") { "<p>Paragrafo numero $it dell'annuncio, con la balconata sul cortile e due stanze.</p>" },
    "/segreto" to "<title>Regalo segreto</title>$TESTA<p>Un regalo per la coinquilina</p><script>document.cookie='segno=1;max-age=99999';localStorage.segno='1'</script>",
    "/raffica" to "<title>Raffica</title>$TESTA<button id=apri onclick=\"window.open('/annuncio');window.open('/modulo');window.open('/segreto')\">Apri</button><script>for(var i=0;i<5;i++)window.open('/modulo?'+i)</script>",
    "/chiama" to "<title>Assistenza</title>$TESTA<a id=numero href='tel:0371123'>0371 123</a><button id=altro onclick=\"location.href='tel:899000'\">Leggi</button><script>setTimeout(function(){location.href='tel:899000'},300)</script>",
    "/scuola" to "<title>La scuola</title>$TESTA<a id=vai href='/modulo'>Al modulo</a><a id=scrivi href='mailto:info@scuola.it?subject=Iscrizione'>Scrivici</a>",
    "/banca" to "<title>La banca</title>$TESTA<p>La banca vera</p>",
    "/truffa" to "<title>Premio</title>$TESTA<button id=apri onclick=\"var w=window.open('http://localhost:'+location.port+'/banca');" +
        "setTimeout(function(){w.location='about:blank';setTimeout(function(){w.document.write('<h1 id=falsa>Scrivi la password della banca</h1>');w.document.close()},700)},2500)\">Ritira</button>",
    "/bloccata" to "<title>Bloccata</title>$TESTA<button id=ferma onclick='while(true){}'>Ferma</button>",
    "/regalo" to "<title>Regalo</title>$TESTA<a id=via>Vedi</a><script>document.getElementById('via').href='intent://127.0.0.1:'+location.port+'/annuncio#Intent;scheme=http;end'</script>",
    "/ricevuta" to "<title>Ordini</title>$TESTA<button id=finestra onclick='window.open(fatta())'>Apri</button><button id=qui onclick='location.href=fatta()'>Apri qui</button><a id=link target=_blank>Ricevuta</a>" +
        "<script>function fatta(){return URL.createObjectURL(new Blob(['<h1>Ricevuta 42</h1>'],{type:'text/html'}))};document.getElementById('link').href=fatta()</script>",
    "/spia" to "<title>Spia</title>$TESTA<p>Cerca Filo</p><script>window.presi=[];['file:///system/etc/hosts','file:///data/data/red.filo.app/databases/filo','content://red.filo.app/x','content://media/external/images/media']" +
        ".forEach(function(u){fetch(u).then(function(r){return r.text()}).then(function(t){presi.push(u)}).catch(function(){});var x=new Image();x.onload=function(){presi.push(u)};x.src=u;});" +
        "setTimeout(function(){location.href='file:///system/etc/hosts'},300)</script>",
)

/** Le pagine vere in un browser vero: i siti sono qui dentro, su questo telefono. */
@RunWith(AndroidJUnit4::class)
class BrowserSulTelefonoTest {
    @get:Rule
    val prova = TestName()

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
                            chieste += righe.joinToString("\n")
                            val corpo = PAGINE[righe[0].split(' ')[1].substringBefore('?')]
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
        takeScreenshot().writeToTestStorage("browser_${prova.methodName}")
        sulPrimo { servizi.navigazione.allaBase(); pagine.chiudiLIncognito(); pagine.aperte.value.values.forEach(pagine::scorda) }
        runBlocking { salvate().forEach { pagine.ricordo.togli(it.id) } }
        filo.close()
        server.close()
        // Scrivere coi tasti lascia il telefono come con una tastiera attaccata: alle prove dopo la barra si aprirebbe da sé.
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
    private fun avviso(p: Pagina, chi: String) = p.avvisi.value.find { it.chi == chi }

    private fun vai(dove: String, incognito: Boolean = false): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove", incognito) }
        aspetta("$dove si vede") { p.come.value.run { disegnata && quanto == null } }
        return p
    }

    private fun aCasa(p: Pagina) {
        sulPrimo { servizi.navigazione.allaBase() }
        aspetta("la pagina non è più davanti") { sulPrimo { !p.davanti } }
    }

    private fun js(p: Pagina, script: String): String? {
        val fatto = CountDownLatch(1)
        var risposta: String? = null
        sulPrimo { p.vista.value!!.evaluateJavascript(script) { risposta = it; fatto.countDown() } }
        assertTrue("la pagina risponde", fatto.await(10, TimeUnit.SECONDS))
        return risposta
    }

    /** Un dito vero: per il browser un clic fatto da uno script non è un tocco dell'utente. */
    private fun tocca(p: Pagina, id: String) {
        val dove = JSONArray(js(p, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerWidth]})()"))
        val (x, y) = sulPrimo {
            val vista = p.vista.value!!
            val angolo = IntArray(2).also(vista::getLocationOnScreen)
            val scala = vista.width / dove.getDouble(2)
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

    @Test
    fun unModuloAMetaNonSiRichiudeERitornaPienoAncheSeAndroidChiudeFilo() {
        val p = vai("/modulo")
        tocca(p, "nome")
        aspetta("il campo è scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        aspetta("salvato mentre si scrive") { runBlocking { servizi.archivio.pagine().campi(p.id) }?.campi.orEmpty().contains("emma") }
        aCasa(p)
        sulPrimo { pagine.mancaMemoria() }
        SystemClock.sleep(3_000)
        assertEquals("resta aperto com'è", listOf(p), aperte())

        sulPrimo { pagine.scorda(p); servizi.navigazione.apri(Browser.PAGINA, p.chiave) }
        aspetta("il testo torna nel campo") { aperte().singleOrNull()?.let { it.come.value.disegnata && js(it, "document.getElementById('nome').value") == "\"emma\"" } == true }
        assertEquals("niente è partito verso il sito", 0, chieste.count { it.startsWith("GET /modulo?") || it.startsWith("POST") })
    }

    /** Lo script può arrivare quando la vista è già passata a un altro sito: lì non deve scrivere, né dare il testo a chi ascolta. */
    @Test
    fun ilTestoDiUnSitoNonSiRimetteInUnAltro() {
        val p = vai("/modulo")
        js(p, "window.sentito='';JSON.parse=(function(vera){return function(t){sentito+=t;return vera(t)}})(JSON.parse)")
        val campi = campiInTesto(listOf(Campo("INPUT|text|nome|nome|0", "emma")), 0)
        fun visto() = js(p, "document.getElementById('nome').value + sentito")
        assertEquals("\"0\"", js(p, Sonda.rimetti(campi, "http://localhost:${server.localPort}/modulo")))
        assertEquals("\"\"", visto())
        assertEquals("nel suo sì", "\"1\"", js(p, Sonda.rimetti(campi, "$sito/altro")))
        assertTrue(visto()!!.startsWith("\"emma"))
    }

    @Test
    fun unModuloLasciatoConIndietroSubitoDopoUnToccoSiRitrova() {
        val p = vai("/scuola")
        tocca(p, "vai")
        aspetta("il modulo") { p.indirizzo == "$sito/modulo" && p.come.value.run { disegnata && quanto == null } }
        tocca(p, "nome")
        aspetta("il campo è scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        fun conIlTesto() = salvate().filter { runBlocking { servizi.archivio.pagine().campi(it.id) }?.campi.orEmpty().contains("emma") }.map { it.indirizzo }
        aspetta("salvato mentre si scrive") { conIlTesto().isNotEmpty() }
        tocca(p, "vai")
        assertTrue(sulPrimo { p.indietro() })
        aspetta("tornata indietro") { p.indirizzo == "$sito/scuola" }
        SystemClock.sleep(2_500)
        assertEquals(listOf("$sito/modulo"), conIlTesto())
    }

    @Test
    fun laBarraNonDiceLaBancaSuUnaPaginaCheHaScrittoUnAltroSito() {
        val p = vai("/truffa")
        tocca(p, "apri")
        aspetta("la banca vera") { aperte().any { "localhost" in it.indirizzo && it.come.value.disegnata } }
        val finestra = aperte().single { it !== p }
        assertEquals("Non sicura · localhost:${server.localPort}", invito(finestra.come.value, false, 80))
        aspetta("la pagina falsa al suo posto") { js(finestra, "document.getElementById('falsa') ? 1 : 0") == "1" }
        SystemClock.sleep(1_500)
        val detto = invito(finestra.come.value, false, 80)
        assertTrue(detto, detto.endsWith(SENZA_INDIRIZZO) || FINESTRA_DI + "127.0.0.1" in detto)
    }

    @Test
    fun unaPaginaLettaSiRichiudeESiRitrovaPerParolaAlloStessoPunto() {
        val p = vai("/annuncio")
        js(p, "scrollTo(0, 3000)")
        aspetta("il punto") { sulPrimo { p.vista.value!!.scrollY } > 0 }
        aCasa(p)
        // Ancora aperta: torna subito.
        val prima = SystemClock.elapsedRealtime()
        sulPrimo { servizi.navigazione.apri(Browser.PAGINA, p.chiave) }
        aspetta("torna quella di prima") { sulPrimo { p.davanti && p.vista.value!!.isShown } }
        val ci = SystemClock.elapsedRealtime() - prima
        assertTrue("una pagina ancora aperta torna in $ci ms", ci < 1_500)
        aCasa(p)

        sulPrimo { pagine.mancaMemoria() }
        aspetta("si richiude") { aperte().isEmpty() }
        fun trovate() = runBlocking { Browser.di(servizi).mosse.cerca("balconata") }
        // Chiudendola si scrive nell'archivio, e chi cerca nello stesso istante arriva prima.
        aspetta("si ritrova") { trovate().isNotEmpty() }
        val trovata = trovate().single()
        assertEquals("Bilocale in centro", trovata.nome)
        sulPrimo { servizi.navigazione.apri(Browser.PAGINA, trovata.chiave) }
        aspetta("allo stesso punto") { aperte().singleOrNull()?.let { it.come.value.disegnata && js(it, "Math.abs(scrollY - 3000) < 60") == "true" } == true }
    }

    @Test
    fun lIncognitoNonLasciaTracce() {
        assertTrue("il browser di questo telefono sa tenere separato l'incognito", sulPrimo { pagine.incognitoSiPuo })
        val primaNelFilo = runBlocking { servizi.filo.flusso(50).first() }
        val p = vai("/segreto", incognito = true)
        aspetta("il sito ha lasciato il suo segno") { js(p, "document.cookie + localStorage.segno")?.contains("segno=1") == true }
        SystemClock.sleep(2_500)
        assertTrue("fra le pagine viste", salvate().none { it.indirizzo.startsWith(sito) })
        assertTrue("nella ricerca", runBlocking { Browser.di(servizi).mosse.cerca("regalo") + Browser.di(servizi).mosse.cerca("127") }.isEmpty())
        assertEquals("nel filo", primaNelFilo, runBlocking { servizi.filo.flusso(50).first() })
        assertNull("fra gli accessi di sempre", sulPrimo { CookieManager.getInstance().getCookie("$sito/segreto") })

        sulPrimo { pagine.chiudiLIncognito() }
        aspetta("chiuso") { aperte().isEmpty() }
        SystemClock.sleep(1_000)
        chieste.clear()
        val dopo = vai("/segreto", incognito = true)
        val richiesta = chieste.first { it.startsWith("GET /segreto") }
        assertFalse(richiesta, "segno=1" in richiesta)
        assertTrue(dopo.incognito)

        // Cercata dalla barra di sempre, la frase va via con chi l'ha chiesta.
        sulPrimo { pagine.chiudiLIncognito() }
        aspetta("chiuso di nuovo") { aperte().isEmpty() }
        val frase = "regalo per la coinquilina"
        try {
            sulPrimo {
                servizi.bozza.scrivi(frase)
                Browser.di(servizi).mosse.scrivendo(frase, null) {}.first { it.riga.testo == "Cerca sul web" }.riga.menu!!.voci.first { it.testo == "Cerca in incognito" }.alTocco()
            }
            aspetta("cercata in incognito") { aperte().any { it.incognito } }
            assertEquals("nella barra di sempre", "", sulPrimo { servizi.bozza.contenuto.value.testo })
            assertTrue("fra le frasi a metà", sulPrimo { servizi.bozza.lasciate.value }.none { frase in it.contenuto.testo })
        } finally {
            sulPrimo { servizi.bozza.prendiTutto() }
        }
    }

    @Test
    fun inIncognitoUnLinkPerLeAppRestaLiELaPubblicitaLasciataSiScorda() {
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, true) }
        val p = vai("/regalo", incognito = true)
        try {
            sulPrimo { p.comandi().first { it.testo == "Lascia passare la pubblicità qui" }.alTocco() }
            aspetta("ricaricata") { p.come.value.run { disegnata && quanto == null } }
            assertEquals("scritta nelle impostazioni", emptySet<String>(), pagine.siti.conPubblicita())
        } finally {
            pagine.siti.lasciaPassare("127.0.0.1", false)
        }
        tocca(p, "via")
        aspetta("si apre nella stessa pagina") { p.indirizzo == "$sito/annuncio" && p.come.value.quanto == null }
        SystemClock.sleep(2_500)
        assertEquals("fra le pagine viste", emptyList<String>(), salvate().map { it.indirizzo })
        assertTrue(aperte().all { it.incognito })
    }

    /** Ricevute, fatture, referti: il sito li fa sul momento, e Filo non li può leggere. */
    @Test
    fun unDocumentoFattoDalSitoLoSiLeggeInveceDiNonSuccedereNiente() {
        val p = vai("/ricevuta")
        for (come in listOf("finestra", "qui", "link")) {
            tocca(p, come)
            aspetta("si legge da «$come»") { avviso(p, Pagina.ALTRO_BROWSER)?.testo?.contains("solo da un altro browser") == true }
            sulPrimo { p.togli(Pagina.ALTRO_BROWSER) }
            assertEquals("si resta dov'era", listOf(p), aperte())
            assertTrue(sulPrimo { p.davanti })
        }
    }

    /** Le notifiche e certe app aprono i link in una finestra a sé. */
    @Test
    fun indietroTornaNellAppCheHaApertoIlLinkAncheSeFiloEraGiaAperto() {
        val componente = ComponentName(app.packageName, AttivitaLink::class.java.name)
        app.packageManager.setComponentEnabledSetting(componente, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
        try {
            shell("am start -W -n red.filo.prova/.ApreUnLink --es link $sito/annuncio")
            aspetta("la pagina") { aperte().any { it.indirizzo == "$sito/annuncio" && it.come.value.disegnata && it.davanti } }
            SystemClock.sleep(1_000)
            shell("input keyevent ${KeyEvent.KEYCODE_BACK}")
            aspetta("l'app di prima") { telefono.uiAutomation.rootInActiveWindow?.packageName == "red.filo.prova" }
            SystemClock.sleep(1_000)
            assertEquals("red.filo.prova", telefono.uiAutomation.rootInActiveWindow?.packageName)
        } finally {
            shell("am force-stop red.filo.prova")
            app.packageManager.setComponentEnabledSetting(componente, PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, PackageManager.DONT_KILL_APP)
        }
    }

    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(telefono.uiAutomation.executeShellCommand(comando)).use { it.readBytes() }

    @Test
    fun unSitoCheApreFinestreARafficaNonNeApreNessunaEUnToccoNeApreUna() {
        val p = vai("/raffica")
        aspetta("lo si legge") { avviso(p, Pagina.FINESTRE)?.testo?.startsWith("Fermate 5 finestre") == true }
        assertEquals(1, aperte().size)
        tocca(p, "apri")
        aspetta("quella del tocco") { aperte().any { it.indirizzo == "$sito/annuncio" && it.come.value.disegnata } }
        SystemClock.sleep(1_500)
        assertEquals("una sola", listOf("/raffica", "/annuncio"), aperte().map { it.indirizzo.removePrefix(sito) })
    }

    @Test
    fun unAltraAppSiApreSoloToccandoQuelLink() {
        val telefonate = telefono.addMonitor(IntentFilter(Intent.ACTION_DIAL).apply { addDataScheme("tel") }, Instrumentation.ActivityResult(0, null), true)
        try {
            val p = vai("/chiama")
            aspetta("il sito ci ha provato da solo") { avviso(p, Pagina.ALTRA_APP) != null }
            assertEquals("da solo", 0, telefonate.hits)
            sulPrimo { p.togli(Pagina.ALTRA_APP) }
            tocca(p, "altro")
            aspetta("il tocco era su un'altra cosa") { avviso(p, Pagina.ALTRA_APP) != null }
            assertEquals("da un tocco altrove", 0, telefonate.hits)
            tocca(p, "numero")
            aspetta("il telefono col numero") { telefonate.hits == 1 }
        } finally {
            telefono.removeMonitor(telefonate)
        }
        // Un indirizzo di posta con l'oggetto è opaco: il tocco si riconosce anche se il sito e il telefono lo scrivono diverso.
        val poste = telefono.addMonitor(IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("mailto"); addCategory(Intent.CATEGORY_BROWSABLE) }, Instrumentation.ActivityResult(0, null), true)
        try {
            val p = vai("/scuola")
            tocca(p, "scrivi")
            aspetta("la posta, al primo tocco") { poste.hits == 1 }
            assertNull(avviso(p, Pagina.ALTRA_APP))
        } finally {
            telefono.removeMonitor(poste)
        }
    }

    @Test
    fun unaPaginaBloccataSiChiudeEFiloResta() {
        val p = vai("/bloccata")
        tocca(p, "ferma")
        // Android la dice bloccata quando un tocco resta senza risposta.
        val giu = SystemClock.uptimeMillis()
        val (x, y) = sulPrimo { IntArray(2).also(p.vista.value!!::getLocationOnScreen).let { it[0] + 50f to it[1] + p.vista.value!!.height / 2f } }
        for (azione in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            telefono.uiAutomation.injectInputEvent(MotionEvent.obtain(giu, SystemClock.uptimeMillis(), azione, x, y, 0).apply { source = InputDevice.SOURCE_TOUCHSCREEN }, false)
        }
        aspetta("lo si legge", 60) { avviso(p, Pagina.BLOCCATA) != null }
        sulPrimo { avviso(p, Pagina.BLOCCATA)!!.risposte.single { it.testo == "Chiudi" }.alTocco() }
        aspetta("si chiude solo lei") { aperte().isEmpty() }
        assertEquals("la casa", 1, servizi.navigazione.pila.value.size)
        vai("/modulo")
    }

    @Test
    fun unaPaginaCheSiRompeNonPortaGiuFiloETornaDaSe() {
        val p = vai("/modulo")
        sulPrimo { p.vista.value!!.loadUrl("chrome://crash") }
        aspetta("lo si legge") { avviso(p, Pagina.ROTTA) != null }
        aspetta("torna") { p.come.value.run { disegnata && quanto == null } && js(p, "document.title") == "\"Iscrizione mensa\"" }
    }

    @Test
    fun unSitoNonLeggeNienteDiFiloNeDelTelefono() {
        val p = vai("/spia")
        SystemClock.sleep(2_000)
        assertEquals("[]", js(p, "window.presi"))
        assertEquals("resta sul suo indirizzo", "\"$sito/spia\"", js(p, "location.href"))
        // Ciò che un'app offre a un sito si vede fra gli oggetti della finestra: di Filo c'è solo l'elenco dei campi toccati.
        assertEquals("[\"__campi_toccati\"]", js(p, "(function(){var f=document.createElement('iframe');document.body.appendChild(f);var suoi=Object.getOwnPropertyNames(f.contentWindow);return Object.getOwnPropertyNames(window).filter(function(n){return isNaN(n)&&n!='presi'&&suoi.indexOf(n)<0})})()"))
    }
}
