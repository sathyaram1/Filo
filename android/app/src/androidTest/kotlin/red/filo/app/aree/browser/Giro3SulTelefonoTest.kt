package red.filo.app.aree.browser

import android.app.Application
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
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
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi

private const val TESTA3 = "<meta name=viewport content='width=device-width'><style>body{margin:0}button,a,input{display:block;font-size:24px;margin:24px;padding:12px}</style>"
private fun righe(quante: Int = 200) = (1..quante).joinToString("") { "<p>Paragrafo numero $it dell'annuncio, con la balconata sul cortile.</p>" }

private val PAGINE3 = mapOf(
    "/allega" to "<title>Allega</title>$TESTA3<input id=foto type=file accept='image/*,application/pdf'><input id=estensioni type=file accept='.pdf,.doc,.docx'><input id=documenti type=file accept='application/pdf,application/msword'><input id=tutto type=file>",
    "/controllato" to "<title>Iscrizione mensa</title>$TESTA3<form onsubmit=\"event.preventDefault();document.getElementById('errore').textContent='Manca il codice fiscale'\"><input id=nome name=nome><input id=cf name=cf><button id=invia>Invia</button></form><p id=errore></p>",
    "/riservato" to "<title>Iscrizione mensa</title>$TESTA3<form><input id=nome name=nome></form>",
    "/accedi" to "<title>Accedi</title>$TESTA3<h1>Accedi al portale</h1><form><input id=nome name=nome></form>",
    "/testata" to "<title>Testata</title>$TESTA3<div style='position:fixed;top:0;left:0;right:0;height:64px;line-height:64px;background:#eee;text-align:center'>Comune di Lodi, servizi ai cittadini</div><div style='height:64px'></div>" + righe(),
    "/testata-elenco" to "<title>Testata</title>$TESTA3<header style='position:sticky;top:0;height:64px;background:#eee'><ul style='margin:0;padding:20px;text-align:center'><li>Il giornale della provincia</li></ul></header>" + righe(),
    "/ripetuto" to "<title>Ripetuto</title>$TESTA3" + (1..60).joinToString("") { "<p style='height:220px;margin:0'>Leggi tutto e scopri il prezzo</p>" },
    "/interno" to "<title>Interno</title>$TESTA3<style>html,body{height:100%;overflow:hidden}#dentro{height:100%;overflow:auto}</style><div id=dentro>" + righe() + "</div>",
    "/condividi" to "<title>Condividi</title>$TESTA3<a id=numero target=_blank href='tel:0371123'>Chiama</a>",
    "/annuncio" to "<title>Bilocale</title>$TESTA3" + righe(20),
    "/regalo" to "<title>Regalo</title>$TESTA3<a id=blank target=_blank href='/annuncio'>Vedi</a><a id=noopener rel=noopener target=_blank href='/segno'>Vedi</a>",
    "/segno" to "<title>Segno</title>$TESTA3<script>document.cookie='segno3=1;max-age=99999'</script>",
    "/cerca" to "<title>Negozio</title>$TESTA3<form action=/annuncio><input id=q name=q placeholder='Cerca nel negozio'></form><p>Benvenuto nel negozio</p>",
)

/** Esplorazione del giro 3: ogni caso dice nel messaggio cosa ha visto. */
@RunWith(AndroidJUnit4::class)
class Giro3SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val pagine = Browser.di(servizi).pagine
    private val chieste = CopyOnWriteArrayList<String>()
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val sito = "http://127.0.0.1:${server.localPort}"

    /** L'accesso è scaduto: il modulo rimanda alla pagina di accesso, che sta su un altro sito. */
    @Volatile private var scaduto = false
    private lateinit var filo: ActivityScenario<AttivitaPrincipale>

    @Before
    fun apri() {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val chi = runCatching { server.accept() }.getOrNull() ?: return@thread
                thread(isDaemon = true) {
                    runCatching {
                        chi.use {
                            val prima = it.getInputStream().bufferedReader().run { generateSequence { readLine()?.takeIf(String::isNotEmpty) }.toList() }
                            chieste += prima.joinToString("\n")
                            val dove = prima[0].split(' ')[1].substringBefore('?')
                            val uscita = it.getOutputStream()
                            if (scaduto && dove == "/riservato") {
                                uscita.write("HTTP/1.1 302 Found\r\nLocation: http://localhost:${server.localPort}/accedi\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray())
                            } else {
                                val byte = PAGINE3[dove].orEmpty().toByteArray()
                                uscita.write("HTTP/1.1 ${if (byte.isEmpty()) "404 Not Found" else "200 OK"}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray())
                                uscita.write(byte)
                            }
                            uscita.flush()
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
        filo.close()
        server.close()
        telefono.setInTouchMode(true)
    }

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    private fun comeStanno() = sulPrimo { pagine.aperte.value.values.map { p -> "${p.come.value} aMeta=${p.aMeta} ${p.avvisi.value.map(Avviso::testo)}" } }.toString()

    private fun aspetta(cosa: String, secondi: Int = 30, vero: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + secondi * 1000
        while (!vero()) {
            check(SystemClock.elapsedRealtime() < fine) { "$cosa: non è successo in $secondi secondi. Aperte: ${comeStanno()}" }
            SystemClock.sleep(50)
        }
    }

    private fun salvate() = runBlocking { servizi.archivio.pagine().ultime(100).first() }
    private fun aperte() = sulPrimo { pagine.aperte.value.values.toList() }
    private fun campi(id: Long) = runBlocking { servizi.archivio.pagine().campi(id) }?.campi
    private fun Pagina.pronta() = come.value.run { disegnata && quanto == null }

    private fun vai(dove: String, incognito: Boolean = false): Pagina {
        val p = sulPrimo { pagine.apri("$sito$dove", incognito) }
        aspetta("$dove si vede") { p.pronta() }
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

    private fun scrivi(p: Pagina, campo: String, cosa: String) {
        tocca(p, campo)
        aspetta("il campo è scelto") { js(p, "document.activeElement.id") == "\"$campo\"" }
        telefono.sendStringSync(cosa)
        aspetta("salvato mentre si scrive") { campi(p.id).orEmpty().contains(cosa) }
    }

    /** Si richiude come dopo mezz'ora, e si riapre dal filo. → quella riaperta, o quella di prima se è rimasta. */
    private fun richiudiERiapri(p: Pagina): Pagina {
        aCasa(p)
        sulPrimo { pagine.mancaMemoria() }
        SystemClock.sleep(3_000)
        if (p in aperte()) sulPrimo { pagine.scorda(p) }
        sulPrimo { servizi.navigazione.apri(Browser.PAGINA, p.chiave) }
        aspetta("riaperta") { aperte().any { it.pronta() } }
        SystemClock.sleep(5_000)
        return aperte().single()
    }

    private fun Intent.leggi() = "$action tipo=$type tipi=${getStringArrayExtra(Intent.EXTRA_MIME_TYPES)?.toList()}"

    @Test
    fun allegaCosaChiedeAlTelefono() {
        val p = vai("/allega")
        val visti = mutableListOf<String>()
        sulPrimo {
            p.vista.value!!.webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(vista: WebView, risposta: ValueCallback<Array<Uri>>, cosa: FileChooserParams): Boolean {
                    visti += "${cosa.acceptTypes.toList()} -> ${cosa.createIntent().leggi()}"
                    risposta.onReceiveValue(null)
                    return true
                }
            }
        }
        for (id in listOf("foto", "estensioni", "documenti", "tutto")) { val prima = visti.size; tocca(p, id); aspetta(id) { visti.size > prima } }
        assertEquals("VISTO", "", visti.joinToString("\n") + " webview=" + WebView.getCurrentWebViewPackage()?.versionName)
    }

    @Test
    fun allegaConDueTipiLiOffreTuttiEDue() {
        val p = vai("/allega")
        val lanciati = mutableListOf<Intent>()
        sulPrimo { pagine.allegati.lancia = { lanciati += it } }
        for (id in listOf("estensioni", "documenti")) {
            val prima = lanciati.size
            tocca(p, id)
            aspetta(id) { lanciati.size > prima }
            sulPrimo { pagine.allegati.arrivati(0, null) }
            SystemClock.sleep(500)
        }
        @Suppress("DEPRECATION")
        val dentro = lanciati.map { (it.getParcelableExtra(Intent.EXTRA_INTENT) as? Intent ?: it) }
        assertTrue("VISTO " + dentro.joinToString("\n") { it.leggi() }, dentro.all { it.getStringArrayExtra(Intent.EXTRA_MIME_TYPES)?.size == 2 || it.type == "*/*" })
    }

    @Test
    fun unModuloFermatoDalSitoRestaAMeta() {
        val p = vai("/controllato")
        scrivi(p, "nome", "emma")
        tocca(p, "invia")
        aspetta("il sito lo ferma") { js(p, "document.getElementById('errore').textContent") == "\"Manca il codice fiscale\"" }
        SystemClock.sleep(3_000)
        val dopo = "aMeta=${sulPrimo { p.aMeta }} salvato=${campi(p.id)} nel campo=${js(p, "document.getElementById('nome').value")}"
        aCasa(p)
        sulPrimo { pagine.mancaMemoria() }
        SystemClock.sleep(3_000)
        val resta = p in aperte()
        if (!resta) sulPrimo { servizi.navigazione.apri(Browser.PAGINA, p.chiave) }
        aspetta("riaperta") { aperte().any { it.pronta() } }
        SystemClock.sleep(3_000)
        val alla = js(aperte().single(), "document.getElementById('nome').value")
        assertEquals("VISTO $dopo; resta aperta=$resta; ${comeStanno()}", "\"emma\"", alla)
    }

    @Test
    fun unModuloConLAccessoScadutoRitrovaIlTesto() {
        val p = vai("/riservato")
        scrivi(p, "nome", "emma")
        aCasa(p)
        sulPrimo { pagine.scorda(p) }
        scaduto = true
        sulPrimo { servizi.navigazione.apri(Browser.PAGINA, p.chiave) }
        aspetta("la pagina di accesso") { aperte().any { it.pronta() && "accedi" in it.indirizzo } }
        SystemClock.sleep(6_000)
        val q = aperte().single()
        val altrove = js(q, "document.getElementById('nome').value")
        val avvisi = comeStanno()
        scaduto = false
        js(q, "location.href='$sito/riservato'")
        aspetta("di nuovo il modulo") { q.pronta() && q.indirizzo == "$sito/riservato" }
        SystemClock.sleep(3_000)
        val alla = js(q, "document.getElementById('nome').value")
        val archivio = salvate().map { "${it.id} ${it.indirizzo} campi=${campi(it.id)}" }
        assertEquals("VISTO nell'altro sito: $altrove, $avvisi; al ritorno: $alla, ${comeStanno()}; archivio: $archivio", "\"\" / \"emma\"", "$altrove / $alla")
    }

    private fun punto(dove: String, scendi: String, leggi: String) {
        val p = vai(dove)
        js(p, scendi)
        SystemClock.sleep(500)
        val prima = js(p, leggi)!!.toDouble()
        val q = richiudiERiapri(p)
        val dopo = js(q, leggi)!!.toDouble()
        assertTrue("VISTO prima=$prima dopo=$dopo ${comeStanno()} ${runBlocking { servizi.archivio.pagine().leggi(p.id) }?.punto}", p !== q && Math.abs(prima - dopo) < 100)
    }

    @Test fun ilPuntoConUnaTestataFissa() = punto("/testata", "scrollTo(0, 3000)", "scrollY")
    @Test fun ilPuntoConUnaTestataCheResta() = punto("/testata-elenco", "scrollTo(0, 3000)", "scrollY")
    @Test fun ilPuntoFraFrasiUguali() = punto("/ripetuto", "scrollTo(0, 3000)", "scrollY")
    @Test fun ilPuntoInUnRiquadroCheScorre() = punto("/interno", "document.getElementById('dentro').scrollTo(0, 3000)", "document.getElementById('dentro').scrollTop")

    @Test
    fun unNumeroInUnaFinestraNuovaSiApreAlPrimoTocco() {
        val telefonate = telefono.addMonitor(IntentFilter(Intent.ACTION_DIAL).apply { addDataScheme("tel") }, Instrumentation.ActivityResult(0, null), true)
        try {
            val p = vai("/condividi")
            tocca(p, "numero")
            SystemClock.sleep(4_000)
            assertEquals("VISTO ${comeStanno()} davanti=${sulPrimo { p.davanti }}", "1 / 1", "${telefonate.hits} / ${aperte().size}")
        } finally {
            telefono.removeMonitor(telefonate)
        }
    }

    @Test
    fun inIncognitoUnaFinestraNuovaRestaInIncognito() {
        val p = vai("/regalo", incognito = true)
        for (id in listOf("blank", "noopener")) {
            tocca(p, id)
            aspetta(id) { aperte().size == 2 && aperte().last().pronta() }
            SystemClock.sleep(2_000)
            assertTrue("VISTO ${comeStanno()}", aperte().all { it.incognito } && salvate().isEmpty())
            sulPrimo { pagine.esci(aperte0().last()) }
            aspetta("si torna") { sulPrimo { p.davanti } }
        }
        assertEquals("fra gli accessi di sempre", null, sulPrimo { android.webkit.CookieManager.getInstance().getCookie("$sito/segno") }?.takeIf { "segno3" in it })
    }

    private fun aperte0() = pagine.aperte.value.values.toList()

    @Test
    fun inIncognitoUnIndirizzoScrittoNonButtaIlModulo() {
        val p = vai("/riservato", incognito = true)
        tocca(p, "nome")
        aspetta("il campo è scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        aspetta("a metà") { sulPrimo { p.aMeta } }
        // Ciò che fa Invio nella barra dell'incognito.
        sulPrimo { Browser.di(servizi).mosse.scrivendo("$sito/annuncio", p) { p.vai(it) }.first { it.riga.testo.startsWith("Vai a") }.riga.alTocco() }
        aspetta("la pagina nuova") { aperte().any { it.indirizzo == "$sito/annuncio" && it.pronta() } }
        val dopo = comeStanno()
        sulPrimo { aperte0().last().indietro() }
        SystemClock.sleep(4_000)
        assertEquals("VISTO dopo: $dopo; tornando: ${comeStanno()}", "\"emma\"", js(p, "(document.getElementById('nome')||{}).value"))
    }

    @Test
    fun unaRicercaNonInviataNonEAMeta() {
        val p = vai("/cerca")
        tocca(p, "q")
        aspetta("il campo è scelto") { js(p, "document.activeElement.id") == "\"q\"" }
        telefono.sendStringSync("scarpe")
        SystemClock.sleep(3_000)
        assertEquals("VISTO ${comeStanno()} ${campi(p.id)}", false, sulPrimo { p.aMeta })
    }
}
