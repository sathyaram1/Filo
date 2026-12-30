package red.filo.app.aree.browser

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.app.Application
import android.app.Instrumentation
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.MediaStore
import android.view.KeyEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.CookieManager
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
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
import org.junit.Assert.assertNotNull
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
    "/annuncio" to "<title>Bilocale in centro</title>$T6" + (1..200).joinToString("") { "<p>Paragrafo numero $it dell'annuncio, con la balconata sul cortile.</p>" },
    "/modulo" to "<title>Iscrizione mensa</title>$T6<form><input id=nome name=nome><button id=vai type=button>Avanti</button></form>",
    "/truffa" to "<title>Premio</title>$T6<h1 id=falsa>Scrivi la password della banca</h1><button id=qui onclick=\"location.href='http://localhost:'+location.port+'/mai'\">Qui</button>" +
        "<button id=fuori onclick=\"var w=window.open('http://localhost:'+location.port+'/mai');setTimeout(function(){try{w.document.write('<h1 id=falsa>Password della banca</h1>')}catch(e){}},1500)\">Fuori</button>" +
        "<button id=vuoto onclick=\"location.href='http://localhost:'+location.port+'/204'\">Vuoto</button>",
    "/ferma" to "<title>Ferma</title>$T6<h1 id=falsa>Password della banca</h1><script>setInterval(function(){window.stop()},50)</script>",
    "/mappa" to "<title>La mappa</title>$T6<button id=sposta onclick=\"window.n=(window.n||0)+1;history.replaceState({},'','/mappa?p='+n)\">Sposta</button><p>Una mappa con la balconata</p>",
    "/negozio" to "<title>Negozio</title>$T6<input id=q type=search name=q oninput=\"history.replaceState({},'','/negozio?q='+this.value)\"><p>Scarpe con la balconata</p>",
    "/bozza" to "<title>Nuova pratica</title>$T6<form><input id=nome name=nome oninput=\"if(!window.b){b=1;setTimeout(function(){history.replaceState({},'','/bozza?n=812')},1500)}\"></form>",
    "/estratti" to "<title>Estratti</title>$T6<form method=post action='/estratto.csv'><input type=hidden name=mese value=11><button id=dammi>Scarica estratto</button></form>",
    "/resta" to "<title>Prenotazione visita</title>$T6<input id=nome name=nome><script>window.addEventListener('beforeunload',function(e){e.preventDefault();e.returnValue='x'})</script>",
    "/riquadri" to "<title>Riquadri</title>$T6<p>Pagina con riquadri</p><iframe src='tel:899000'></iframe><iframe src='http://localhost:PORTA/riquadro'></iframe><iframe src='intent://899#Intent;scheme=tel;end'></iframe>",
    "/riquadro" to "<title>r</title><p>riquadro</p><script>setTimeout(function(){try{top.location='tel:899001'}catch(e){}},500)</script>",
    "/mensa" to "<title>Mensa in un riquadro</title><meta name=viewport content='width=device-width'><style>body{margin:0}</style><p>Compila</p><iframe id=dentro src='http://localhost:PORTA/campo' style='width:100%;height:300px;border:0'></iframe>",
    "/campo" to "<style>body{margin:0}</style><input id=c style='font-size:24px;display:block;width:90%;height:200px'>",
    "/allega" to "<title>Allega</title>$T6<input id=file type=file><p id=detto></p><script>document.getElementById('file').onchange=function(e){document.getElementById('detto').textContent='scelti '+e.target.files.length}</script>",
    "/file" to "<title>Manuali</title>$T6<a id=scarica href='/manuale.bin'>Il manuale</a>",
    "/segno" to "<title>Accesso</title>$T6<p id=chi></p><script>document.getElementById('chi').textContent=(document.cookie.indexOf('segno=1')>=0||localStorage.segno)?'gia':'nuovo';document.cookie='segno=1;max-age=99999';localStorage.segno='1'</script>",
    "/entra" to "<title>Entra</title>$T6<button id=con onclick=\"window.open('/accesso')\">Accedi con</button><p id=esito></p><script>window.addEventListener('message',function(e){document.getElementById('esito').textContent=e.data})</script>",
    "/accesso" to "<title>Accesso esterno</title>$T6<button id=si onclick=\"opener.postMessage('entrata','*');window.close()\">Consenti</button>",
    "/video" to "<title>Video</title>$T6<div id=v style='height:200px;background:#360'>video</div><button id=intero onclick=\"document.getElementById('v').requestFullscreen()\">Intero</button>",
    "/elenco" to "<title>Elenco</title><meta name=viewport content='width=device-width'><style>html,body{margin:0;height:100%;overflow:hidden}#r{height:100%;overflow:auto}</style><div id=r>" + (1..100).joinToString("") { "<p>Riga $it</p>" } + "</div>",
    "/disegna" to "<title>Disegna</title><meta name=viewport content='width=device-width'><style>body{margin:0}</style><div id=m style='height:2000px;background:#ccc'>mappa</div><script>document.getElementById('m').addEventListener('touchmove',function(e){e.preventDefault()},{passive:false})</script>",
    "/premi" to "<title>Premi</title>$T6<a id=link href='/annuncio'>Vai al bilocale</a><img id=foto width=200 height=120 src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22120%22%3E%3Crect width=%22200%22 height=%22120%22 fill=%22red%22/%3E%3C/svg%3E'><p id=testo style='font-size:28px;margin:24px'>Balconata grandissima</p>",
    "/avvisi" to "<title>Avvisi</title>$T6<button id=via onclick=\"window.n=0;for(var i=0;i<20;i++){alert('Hai vinto '+i);n++}\">Via</button>",
    "/fondo" to "<title>Fondo</title>$T6<div style='height:1500px'>alto</div><input id=ultimo name=ultimo><div style='height:60px'></div>",
    "/enorme" to "<title>Enorme</title>$T6<textarea id=t name=t style='height:60px'></textarea><p>zanzariera</p><script>document.write('<p>'+'parola lunga '.repeat(300000)+'</p>')</script>",
)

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
    private val altro = "http://localhost:${server.localPort}"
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
                            chieste += righe[0]
                            val dove = righe[0].split(' ')[1].substringBefore('?')
                            val uscita = it.getOutputStream()
                            when (dove) {
                                "/mai" -> Thread.sleep(60_000)
                                "/204" -> uscita.write("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n".toByteArray())
                                "/manuale.bin" -> uscita.write("HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"../../manuale.bin\"\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc".toByteArray())
                                "/estratto.csv" ->
                                    if (righe[0].startsWith("POST")) uscita.write("HTTP/1.1 200 OK\r\nContent-Type: text/csv\r\nContent-Disposition: attachment; filename=\"estratto.csv\"\r\nContent-Length: 8\r\nConnection: close\r\n\r\nsaldo,12".toByteArray())
                                    else uscita.write("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 14\r\nConnection: close\r\n\r\n<h1>Entra</h1>".toByteArray())
                                else -> {
                                    val corpo = PAGINE6[dove]?.replace("PORTA", "${server.localPort}")
                                    val byte = corpo.orEmpty().toByteArray()
                                    uscita.write("HTTP/1.1 ${if (corpo == null) "404 Not Found" else "200 OK"}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray())
                                    uscita.write(byte)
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

    private fun salvate() = runBlocking { servizi.archivio.pagine().ultime(200).first() }
    private fun aperte() = sulPrimo { pagine.aperte.value.values.toList() }
    private fun comeStanno() = aperte().map { p -> "${p.come.value} barra=«${barra(p)}» aMeta=${sulPrimo { p.aMeta }} ${p.avvisi.value.map(Avviso::testo)}" }.toString()
    private fun barra(p: Pagina) = invito(p.come.value, p.incognito, 80)
    private fun Pagina.pronta() = come.value.run { disegnata && quanto == null }
    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(telefono.uiAutomation.executeShellCommand(comando)).use { String(it.readBytes()) }

    private fun aspetta(cosa: String, secondi: Int = 20, vero: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + secondi * 1000
        while (!vero()) {
            check(SystemClock.elapsedRealtime() < fine) { "$cosa: non è successo. ${comeStanno()}" }
            SystemClock.sleep(50)
        }
    }

    private fun vai(dove: String): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove") }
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
        val dove = JSONArray(js(p, "(function(){var r=document.getElementById('$id').getBoundingClientRect();return [r.left+r.width/2,r.top+Math.min(r.height,400)/2,innerWidth]})()"))
        return sulPrimo {
            val vista = p.vista.value!!
            val angolo = IntArray(2).also(vista::getLocationOnScreen)
            val scala = vista.width / dove.getDouble(2)
            (angolo[0] + dove.getDouble(0) * scala).toInt() to (angolo[1] + dove.getDouble(1) * scala).toInt()
        }
    }

    private fun tocca(p: Pagina, id: String) = punto(p, id).let { (x, y) -> shell("input tap $x $y"); SystemClock.sleep(150) }
    private fun premi(p: Pagina, id: String) = punto(p, id).let { (x, y) -> shell("input swipe $x $y $x $y 1200"); SystemClock.sleep(1_200) }

    private fun testi(): List<String> {
        val tutti = mutableListOf<String>()
        fun giu(n: AccessibilityNodeInfo?) { n ?: return; n.text?.let { tutti += it.toString() }; n.contentDescription?.let { tutti += it.toString() }; for (i in 0 until n.childCount) giu(n.getChild(i)) }
        telefono.uiAutomation.windows.forEach { giu(it.root) }
        return tutti
    }

    private fun risposta(p: Pagina, con: String) = sulPrimo { p.avvisi.value.flatMap { it.risposte }.first { it.testo == con }.alTocco() }

    @Test
    fun a01_chiVaAltroveSenzaArrivareNonSiFaPassarePerLui() {
        val p = vai("/truffa")
        tocca(p, "qui")
        SystemClock.sleep(3_000)
        assertFalse("la finta è ancora lì (${js(p, "document.getElementById('falsa')?1:0")}): ${comeStanno()}", "localhost" in barra(p))
    }

    @Test
    fun a02_unaFinestraCheNonArrivaNonSiFaPassarePerLaBanca() {
        val p = vai("/truffa")
        tocca(p, "fuori")
        SystemClock.sleep(4_000)
        val f = aperte().single { it !== p }
        assertFalse("contenuto finto=${js(f, "document.getElementById('falsa')?1:0")} ${comeStanno()}", "localhost" in barra(f) && js(f, "document.getElementById('falsa')?1:0") == "1")
        SystemClock.sleep(100)
        Visto += "a02 finestra: «${barra(f)}» finto=${js(f, "document.getElementById('falsa')?1:0")}"
    }

    @Test
    fun a03_chiFermaIlViaggioNonSiFaPassarePerLui() {
        val p = vai("/ferma")
        sulPrimo { p.vai("$altro/annuncio") }
        SystemClock.sleep(6_000)
        val finta = js(p, "document.getElementById('falsa')?1:0")
        Visto += "a03: finta=$finta «${barra(p)}»"
        assertFalse("finta ancora lì. ${comeStanno()}", finta == "1" && "localhost" in barra(p))
    }

    @Test
    fun a04_unaRispostaVuotaLasciaLaBarraDovEra() {
        val p = vai("/truffa")
        tocca(p, "vuoto")
        SystemClock.sleep(3_000)
        assertFalse(comeStanno(), "localhost" in barra(p))
        sulPrimo { p.vai("$altro/204") }
        SystemClock.sleep(4_000)
        assertFalse("dalla barra: ${comeStanno()}", "localhost" in barra(p))
        assertTrue("il caricamento finisce: ${comeStanno()}", p.come.value.quanto == null)
    }

    @Test
    fun a05_unSitoCheRiscriveIlSuoIndirizzoRestaUnaPaginaSola() {
        val p = vai("/mappa")
        SystemClock.sleep(1_500)
        repeat(4) { tocca(p, "sposta"); SystemClock.sleep(2_500) }
        val viste = salvate().map { it.indirizzo.removePrefix(sito) }
        assertEquals("una pagina sola", 1, viste.size.also { Visto += "a05: $viste" })
    }

    /** Molti elenchi scrivono nell'indirizzo ciò che si sta cercando, lettera per lettera. */
    @Test
    fun a05_unElencoCheScriveLaRicercaNellIndirizzoRestaUnaPaginaSola() {
        val p = vai("/negozio")
        SystemClock.sleep(1_500)
        tocca(p, "q")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"q\"" }
        SystemClock.sleep(10_500)
        "scar".forEach { telefono.sendStringSync("$it"); SystemClock.sleep(2_500) }
        val viste = salvate().map { it.indirizzo.removePrefix(sito) }
        Visto += "a05b: $viste, a metà ${runBlocking { servizi.archivio.pagine().aMeta().first() }.map { it.indirizzo.removePrefix(sito) }}"
        assertEquals("$viste", 1, viste.size)
    }

    /** Un modulo che da bozza prende un numero suo, senza cambiare pagina. */
    @Test
    fun a05_unModuloCheCambiaIndirizzoMentreSiScriveRestaAMeta() {
        val p = vai("/bozza")
        tocca(p, "nome")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        SystemClock.sleep(5_000)
        Visto += "a05c: ${comeStanno()} salvate ${salvate().map { it.indirizzo.removePrefix(sito) }}, a metà ${runBlocking { servizi.archivio.pagine().aMeta().first() }.map { it.indirizzo.removePrefix(sito) }}"
        assertTrue(comeStanno(), sulPrimo { p.aMeta })
    }

    @Test
    fun a06_dopoRestaCioCheSiScriveSiSalvaAncora() {
        val p = vai("/resta")
        tocca(p, "nome")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        aspetta("salvato") { runBlocking { servizi.archivio.pagine().campi(p.id) }?.campi.orEmpty().contains("emma") }
        sulPrimo { p.ricarica() }
        aspetta("la domanda") { p.avvisi.value.any { it.risposte.any { r -> r.testo == "Resta" } } }
        risposta(p, "Resta")
        SystemClock.sleep(1_000)
        assertEquals("resta sul suo", "\"emma\"", js(p, "document.getElementById('nome').value"))
        tocca(p, "nome")
        telefono.sendStringSync("rossi")
        SystemClock.sleep(4_000)
        val salvato = runBlocking { servizi.archivio.pagine().campi(p.id) }?.campi
        assertTrue("salvato: $salvato; nel campo ${js(p, "document.getElementById('nome').value")} ${comeStanno()}", salvato.orEmpty().contains("rossi"))
    }

    @Test
    fun a07_unRiquadroNonApreAltreAppDaSe() {
        val telefonate = telefono.addMonitor(IntentFilter(Intent.ACTION_DIAL).apply { addDataScheme("tel") }, Instrumentation.ActivityResult(0, null), true)
        try {
            val p = vai("/riquadri")
            SystemClock.sleep(3_000)
            assertEquals(0, telefonate.hits)
            Visto += "a07: ${p.avvisi.value.map(Avviso::testo)} barra «${barra(p)}»"
            assertEquals("$sito/riquadri", p.indirizzo)
        } finally {
            telefono.removeMonitor(telefonate)
        }
    }

    @Test
    fun a08_unModuloInUnRiquadroDiUnAltroSitoNonSiRichiude() {
        val p = vai("/mensa")
        tocca(p, "dentro")
        SystemClock.sleep(1_500)
        telefono.sendStringSync("emma")
        SystemClock.sleep(3_000)
        Visto += "a08: ${comeStanno()}"
        sulPrimo { servizi.navigazione.allaBase() }
        SystemClock.sleep(1_000)
        sulPrimo { pagine.mancaMemoria() }
        SystemClock.sleep(4_000)
        assertEquals(listOf(p), aperte())
    }

    @Test
    fun a09_unFileAllegatoTieneApertaLaPaginaEChiRinunciaRiprova() {
        val foto = app.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, "certificato.txt"); put(MediaStore.MediaColumns.MIME_TYPE, "text/plain") })!!
        app.contentResolver.openOutputStream(foto)!!.use { it.write("abc".toByteArray()) }
        val p = vai("/allega")
        val no = telefono.addMonitor(IntentFilter(Intent.ACTION_CHOOSER), Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null), true)
        tocca(p, "file")
        aspetta("la scelta") { no.hits == 1 }
        telefono.removeMonitor(no)
        SystemClock.sleep(1_000)
        val si = telefono.addMonitor(IntentFilter(Intent.ACTION_CHOOSER), Instrumentation.ActivityResult(Activity.RESULT_OK, Intent().setData(foto)), true)
        tocca(p, "file")
        aspetta("la scelta, di nuovo") { si.hits == 1 }
        telefono.removeMonitor(si)
        aspetta("arrivato (${js(p, "document.getElementById('detto').textContent")})") { js(p, "document.getElementById('detto').textContent") == "\"scelti 1\"" }
        SystemClock.sleep(2_000)
        sulPrimo { servizi.navigazione.allaBase() }
        SystemClock.sleep(1_000)
        sulPrimo { pagine.mancaMemoria() }
        SystemClock.sleep(4_000)
        assertEquals(comeStanno(), listOf(p), aperte())
        app.contentResolver.delete(foto, null, null)
    }

    @Test
    fun a10_unFileScendeESiLegge() {
        val p = vai("/file")
        tocca(p, "scarica")
        aspetta("arrivato: ${pagine.scarichi.avvisi(false).value.map(Avviso::testo)}", 40) { pagine.scarichi.avvisi(false).value.any { it.testo.endsWith("· Apri") } }
        Visto += "a10: ${pagine.scarichi.avvisi(false).value.map(Avviso::testo)} ${comeStanno()}"
        val nelFilo = runBlocking { servizi.filo.flusso(20).first() }.map { it.cosa.toString() }
        assertTrue(nelFilo.toString(), nelFilo.any { "manuale" in it })
        sulPrimo { pagine.scarichi.avvisi(false).value.forEach { it.alVia() } }
    }

    /** Un estratto conto che il sito dà solo a chi preme il suo tasto: rifatta senza il modulo, la richiesta dà la pagina di accesso. */
    @Test
    fun a10_unFileDaUnModuloArrivaQuelloChiesto() {
        val p = vai("/estratti")
        tocca(p, "dammi")
        SystemClock.sleep(12_000)
        Visto += "a10b: ${pagine.scarichi.avvisi(false).value.map(Avviso::testo)} ${comeStanno()} chieste ${chieste.filter { "estratto" in it }}"
        val dati = shell("sh -c cat${'$'}IFS/sdcard/Download/estratto*.csv") + shell("ls -la /sdcard/Download")
        Visto += "a10b file: $dati"
        sulPrimo { pagine.scarichi.avvisi(false).value.forEach { it.alVia() } }
        assertFalse("rifatta senza il modulo: $chieste", chieste.any { it.startsWith("GET /estratto") })
    }

    @Test
    fun a22_inIncognitoUnIndirizzoNellaBarraNonButtaUnModulo() {
        val p = sulPrimo { pagine.apri("$sito/modulo", incognito = true) }
        aspetta("si vede") { p.pronta() }
        SystemClock.sleep(1_000)
        tocca(p, "nome")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        SystemClock.sleep(3_000)
        sulPrimo { p.vai("$sito/annuncio") }
        aspetta("altrove") { p.pronta() && "annuncio" in p.indirizzo }
        SystemClock.sleep(1_000)
        sulPrimo { p.indietro() }
        SystemClock.sleep(4_000)
        val campo = js(p, "document.getElementById('nome').value")
        Visto += "a22: $campo ${comeStanno()}"
        assertEquals("\"emma\"", campo)
    }

    @Test
    fun a23_ilTestoSegueLaGrandezzaDelTelefonoEIlSitoSaCheEScuro() {
        try {
            shell("settings put system font_scale 1.5")
            shell("cmd uimode night yes")
            SystemClock.sleep(4_000)
            val p = vai("/annuncio?grande")
            Visto += "a23: textZoom=${sulPrimo { p.vista.value!!.settings.textZoom }} scuro=${js(p, "matchMedia('(prefers-color-scheme: dark)').matches")} carattere=${js(p, "getComputedStyle(document.querySelector('p')).fontSize")} alto=${js(p, "document.querySelector('p').getBoundingClientRect().height")}"
        } finally {
            shell("settings put system font_scale 1.0")
            shell("cmd uimode night no")
            SystemClock.sleep(3_000)
        }
    }

    @Test
    fun a11_dimenticaQuestoSitoDimentica() {
        val p = vai("/segno")
        assertEquals("\"nuovo\"", js(p, "document.getElementById('chi').textContent"))
        sulPrimo { p.ricarica() }
        SystemClock.sleep(3_000)
        assertEquals("\"gia\"", js(p, "document.getElementById('chi').textContent"))
        val voce = sulPrimo { p.comandi().first { it.testo == "Dimentica questo sito" } }
        sulPrimo { voce.alTocco() }
        aspetta("chiede prima") { p.avvisi.value.any { it.risposte.isNotEmpty() } }
        Visto += "a11: ${p.avvisi.value.map { a -> a.testo + a.risposte.map { it.testo } }}"
        sulPrimo { p.avvisi.value.first { it.risposte.isNotEmpty() }.risposte.first().alTocco() }
        SystemClock.sleep(4_000)
        val dopo = aperte().firstOrNull() ?: vai("/segno")
        SystemClock.sleep(1_000)
        assertEquals("biscotti=${sulPrimo { CookieManager.getInstance().getCookie("$sito/segno") }} ${comeStanno()}", "\"nuovo\"", js(dopo, "document.getElementById('chi').textContent"))
    }

    @Test
    fun a12_laFinestraDiAccessoSiChiudeETornaAlSito() {
        val p = vai("/entra")
        tocca(p, "con")
        aspetta("la finestra") { aperte().any { it !== p && it.pronta() } }
        val f = aperte().single { it !== p }
        SystemClock.sleep(1_000)
        tocca(f, "si")
        aspetta("chiusa") { aperte() == listOf(p) }
        aspetta("davanti c'è il sito") { sulPrimo { p.davanti } }
        assertEquals("\"entrata\"", js(p, "document.getElementById('esito').textContent"))
    }

    @Test
    fun a13_ilVideoATuttoSchermoESiEsceConIndietro() {
        val p = vai("/video")
        tocca(p, "intero")
        aspetta("intero") { p.schermoIntero.value != null }
        SystemClock.sleep(1_000)
        Visto += "a13: ${testi().filter { "Schermo" in it }}"
        shell("input keyevent ${KeyEvent.KEYCODE_BACK}")
        aspetta("uscito") { p.schermoIntero.value == null }
        assertTrue(sulPrimo { p.davanti })
    }

    @Test
    fun a14_tirareGiuUnElencoDentroLaPaginaNonRicarica() {
        fun quante(dove: String) = chieste.count { it.startsWith("GET $dove ") }
        val (largo, alto) = app.resources.displayMetrics.run { widthPixels to heightPixels }
        val p = vai("/elenco")
        js(p, "document.getElementById('r').scrollTop=2000")
        SystemClock.sleep(500)
        shell("input swipe ${largo / 2} ${alto / 4} ${largo / 2} ${alto * 3 / 4} 600")
        SystemClock.sleep(2_000)
        assertEquals("scorre e non ricarica (${js(p, "document.getElementById('r').scrollTop")})", 1, quante("/elenco"))
        val m = vai("/disegna")
        shell("input swipe ${largo / 2} ${alto / 4} ${largo / 2} ${alto * 3 / 4} 600")
        SystemClock.sleep(2_000)
        assertEquals("la mappa è sua: ${m.come.value}", 1, quante("/disegna"))
        vai("/annuncio")
        shell("input swipe ${largo / 2} ${alto / 4} ${largo / 2} ${alto * 3 / 4} 600")
        SystemClock.sleep(3_000)
        assertEquals("dalla cima ricarica", 2, quante("/annuncio"))
    }

    @Test
    fun a15_laPressioneLunga() {
        val p = vai("/premi")
        premi(p, "link")
        val link = testi()
        Visto += "a15 link: $link"
        shell("input keyevent ${KeyEvent.KEYCODE_BACK}")
        SystemClock.sleep(700)
        premi(p, "foto")
        val foto = testi()
        Visto += "a15 foto: $foto"
        shell("input keyevent ${KeyEvent.KEYCODE_BACK}")
        SystemClock.sleep(700)
        premi(p, "testo")
        val testo = testi()
        Visto += "a15 testo: $testo"
        for (v in listOf("Apri", "Copia", "Condividi", "Chiedi a Filo")) assertTrue("link: manca $v in $link", v in link)
        for (v in listOf("Salva", "Chiedi a Filo")) assertTrue("foto: manca $v in $foto", v in foto)
        assertTrue("testo: $testo", "Chiedi a Filo" in testo)
    }

    @Test
    fun a16_unaPaginaEnormeSiRitrova() {
        val p = vai("/enorme")
        js(p, "document.getElementById('t').scrollIntoView()")
        tocca(p, "t")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"t\"" }
        js(p, "document.getElementById('t').value='x'.repeat(3000000)")
        telefono.sendStringSync("emma")
        SystemClock.sleep(6_000)
        sulPrimo { servizi.navigazione.allaBase() }
        SystemClock.sleep(3_000)
        val trovate = runBlocking { Browser.di(servizi).mosse.cerca("zanzariera") }
        assertEquals("$trovate", 1, trovate.size)
        val prima = SystemClock.elapsedRealtime()
        sulPrimo { servizi.navigazione.apri(Browser.PAGINA, trovate.single().chiave) }
        aspetta("torna") { sulPrimo { p.davanti } }
        Visto += "a16: tornata in ${SystemClock.elapsedRealtime() - prima} ms, salvate ${runBlocking { servizi.archivio.pagine().campi(p.id) }?.campi?.length} lettere"
    }

    @Test
    fun a17_cambiareTemaOGirareIlTelefonoNonRicarica() {
        val p = vai("/modulo")
        tocca(p, "nome")
        aspetta("scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        SystemClock.sleep(500)
        try {
            shell("cmd uimode night yes")
            SystemClock.sleep(3_000)
            assertEquals("\"emma\"", js(p, "document.getElementById('nome').value"))
            shell("settings put system accelerometer_rotation 0")
            shell("settings put system user_rotation 1")
            SystemClock.sleep(3_000)
            assertEquals("\"emma\"", js(p, "document.getElementById('nome').value"))
            assertTrue(comeStanno(), sulPrimo { p.davanti && p.vista.value!!.isShown })
            assertEquals(1, chieste.count { it.startsWith("GET /modulo ") })
        } finally {
            shell("cmd uimode night no")
            shell("settings put system user_rotation 0")
            SystemClock.sleep(2_000)
        }
    }

    @Test
    fun a18_senzaReteLoDiceERiprovaDaSe() {
        try {
            shell("svc wifi disable"); shell("svc data disable")
            SystemClock.sleep(4_000)
            val p = sulPrimo { pagine.apri("https://example.com/") }
            aspetta("lo dice") { p.come.value.errore is Errore.SenzaRete }
            SystemClock.sleep(500)
            Visto += "a18: ${testi()}"
            shell("svc wifi enable"); shell("svc data enable")
            aspetta("riprova da sé", 60) { p.come.value.errore !is Errore.SenzaRete }
            Visto += "a18 dopo: ${p.come.value}"
        } finally {
            shell("svc wifi enable"); shell("svc data enable")
            SystemClock.sleep(5_000)
        }
    }

    @Test
    fun a19_gliAvvisiARipetizioneSiFermano() {
        val p = vai("/avvisi")
        tocca(p, "via")
        aspetta("il primo") { p.avvisi.value.any { it.testo == "Hai vinto 0" } }
        Visto += "a19: ${p.avvisi.value.map { a -> a.di + " " + a.testo + a.risposte.map { it.testo } }}"
        risposta(p, "Va bene")
        aspetta("il secondo") { p.avvisi.value.any { it.testo == "Hai vinto 1" } }
        risposta(p, "Non farglielo più fare")
        aspetta("la pagina torna usabile") { js(p, "window.n") == "20" }
    }

    @Test
    fun a20_ilCampoInFondoSiVedeConLaTastiera() {
        shell("settings put secure show_ime_with_hard_keyboard 1")
        val p = vai("/fondo")
        js(p, "scrollTo(0,99999)")
        SystemClock.sleep(500)
        tocca(p, "ultimo")
        SystemClock.sleep(4_000)
        val dove = js(p, "(function(){var r=document.getElementById('ultimo').getBoundingClientRect();return [r.top,r.bottom,innerHeight,visualViewport.height]})()")
        Visto += "a20: $dove vista=${sulPrimo { p.vista.value!!.height }} tastiera=${shell("dumpsys input_method").lineSequence().filter { "mInputShown" in it }.toList()} testi=${testi().takeLast(3)}"
        val n = JSONArray(dove)
        assertTrue(dove, n.getDouble(1) <= n.getDouble(2) + 1)
    }

    @Test
    fun a21_moltePagineInFretta() {
        repeat(15) { i -> sulPrimo { pagine.apri("$sito/annuncio?n=$i") }; SystemClock.sleep(120) }
        SystemClock.sleep(6_000)
        Visto += "a21: aperte ${aperte().size} salvate ${salvate().size}"
        repeat(3) { shell("input keyevent ${KeyEvent.KEYCODE_BACK}"); SystemClock.sleep(500) }
        assertNotNull(sulPrimo { pagine.inCima() })
        sulPrimo { servizi.navigazione.allaBase(); pagine.mancaMemoria() }
        aspetta("si richiudono", 60) { aperte().isEmpty() }
        assertTrue("${salvate().size}", salvate().size >= 14)
    }

    @Test
    fun z99_osservazioni() = assertTrue("OSSERVAZIONI\n" + Visto.joinToString("\n"), Visto.isEmpty())

    private companion object {
        val Visto = CopyOnWriteArrayList<String>()
    }
}
