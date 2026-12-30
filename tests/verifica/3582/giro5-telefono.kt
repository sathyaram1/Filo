package red.filo.app.aree.browser

import android.app.Application
import android.os.SystemClock
import android.util.Base64
import android.view.InputDevice
import android.view.MotionEvent
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.net.InetAddress
import java.net.ServerSocket
import java.security.KeyStore
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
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

private const val TESTA5 = "<meta name=viewport content='width=device-width'><style>body{margin:0}button,a,input{display:block;font-size:24px;margin:24px;padding:12px}</style>"

private val PAGINE5 = mapOf(
    "/annuncio" to "<title>Bilocale in centro</title>$TESTA5<p>Un bilocale con la balconata</p>",
    "/banca" to "<title>La banca</title>$TESTA5<p>La banca col certificato di un altro</p>",
    "/link" to "<title>Notizie</title>$TESTA5<a id=corto href='/breve'>Vai alla banca</a><a id=nuova target=_blank href='/breve'>In una finestra</a>",
    "/cambia" to "<title>Cambia da se</title>$TESTA5<a id=dritto href='BANCA'>Dritto</a><script>setTimeout(function(){location.href='/annuncio'},6000)</script>",
    "/passi" to "<title>Iscrizione mensa</title>$TESTA5<div id=passo><input id=nome name=nome><button id=avanti type=button onclick=\"window.dati=document.getElementById('nome').value;document.getElementById('passo').innerHTML='<input id=classe name=classe><button id=fine type=button>Fine</button>'\">Avanti</button></div>",
    "/scarica" to "<title>Scarica</title>$TESTA5<button id=uno onclick=\"for(var i=0;i<4;i++)(function(i){setTimeout(function(){var a=document.createElement('a');a.href='/file'+i+'.bin';document.body.appendChild(a);a.click()},i*1500)})(i)\">Leggi l'articolo</button>",
    "/ordine" to "<title>Ordine</title>$TESTA5<form method=post action=/fatto><button id=manda>Ordina</button></form>",
    "/fatto" to "<title>Ordine fatto</title>$TESTA5<p>Ordine 42 ricevuto</p>",
)

/**
 * Per girare vuole un telefono finto: si copia in android/app/src/androidTest/kotlin/red/filo/app/aree/browser/ col nome
 * Giro5SulTelefonoTest.kt. Se è rossa, il messaggio dice cosa si è visto.
 */
@RunWith(AndroidJUnit4::class)
class Giro5SulTelefonoTest {
    private val telefono = InstrumentationRegistry.getInstrumentation()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val pagine = Browser.di(servizi).pagine
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val sicuro: ServerSocket = KeyStore.getInstance("PKCS12").run {
        load(Base64.decode(CHIAVE, Base64.DEFAULT).inputStream(), "prova".toCharArray())
        val chiavi = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).also { it.init(this, "prova".toCharArray()) }
        SSLContext.getInstance("TLS").also { it.init(chiavi.keyManagers, null, null) }.serverSocketFactory.createServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    }
    private val sito = "http://127.0.0.1:${server.localPort}"
    private val banca = "https://localhost:${sicuro.localPort}/banca"
    private lateinit var filo: ActivityScenario<AttivitaPrincipale>

    private fun servi(da: ServerSocket) = thread(isDaemon = true) {
        while (!da.isClosed) {
            val chi = runCatching { da.accept() }.getOrNull() ?: return@thread
            thread(isDaemon = true) {
                runCatching {
                    chi.use {
                        val righe = it.getInputStream().bufferedReader().run { generateSequence { readLine()?.takeIf(String::isNotEmpty) }.toList() }
                        val dove = righe[0].split(' ')[1].substringBefore('?')
                        val uscita = it.getOutputStream()
                        when {
                            dove == "/breve" -> uscita.write("HTTP/1.1 302 Found\r\nLocation: $banca\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray())
                            dove.startsWith("/file") -> uscita.write("HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=${dove.drop(1)}\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc".toByteArray())
                            else -> {
                                val byte = PAGINE5[dove].orEmpty().replace("BANCA", banca).toByteArray()
                                uscita.write("HTTP/1.1 ${if (byte.isEmpty()) "404 Not Found" else "200 OK"}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${byte.size}\r\nConnection: close\r\n\r\n".toByteArray())
                                uscita.write(byte)
                            }
                        }
                        uscita.flush()
                    }
                }
            }
        }
    }

    @Before
    fun apri() {
        servi(server)
        servi(sicuro)
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
        filo = ActivityScenario.launch(AttivitaPrincipale::class.java)
    }

    @After
    fun chiudi() {
        sulPrimo { servizi.navigazione.allaBase(); pagine.chiudiLIncognito(); pagine.aperte.value.values.forEach(pagine::scorda) }
        runBlocking { servizi.archivio.pagine().ultime(100).first().forEach { pagine.ricordo.togli(it.id) } }
        filo.close()
        server.close()
        sicuro.close()
        telefono.setInTouchMode(true)
    }

    private fun <T> sulPrimo(fai: () -> T): T {
        var esito: Result<T>? = null
        telefono.runOnMainSync { esito = runCatching(fai) }
        return esito!!.getOrThrow()
    }

    private fun aperte() = sulPrimo { pagine.aperte.value.values.toList() }
    private fun comeStanno() = aperte().map { p -> "${p.come.value} aMeta=${sulPrimo { p.aMeta }} ${p.avvisi.value.map(Avviso::testo)}" }.toString()
    private fun Pagina.pronta() = come.value.run { disegnata && quanto == null }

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
        SystemClock.sleep(500)
        return p
    }

    private fun js(p: Pagina, script: String): String? {
        val fatto = CountDownLatch(1)
        var risposta: String? = null
        sulPrimo { p.vista.value!!.evaluateJavascript(script) { risposta = it; fatto.countDown() } }
        fatto.await(10, TimeUnit.SECONDS)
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

    private fun rispondi(p: Pagina, con: String) = sulPrimo { p.avvisi.value.flatMap { it.risposte }.first { it.testo == con }.alTocco() }

    @Test
    fun r2_ilCertificatoNonValidoDopoUnRimandoDallaBarra() {
        val p = sulPrimo { pagine.apri("$sito/breve") }
        aspetta("lo si legge") { p.come.value.errore == Errore.NonSicuro(banca, truffa = false) }
    }

    @Test
    fun r2_ilCertificatoNonValidoDopoUnRimandoDaUnLink() {
        for (come in listOf("corto", "nuova")) {
            tocca(vai("/link"), come)
            aspetta("lo si legge da «$come»") { aperte().any { it.come.value.errore == Errore.NonSicuro(banca, truffa = false) } }
        }
    }

    @Test
    fun r3_unModuloAPassiNonSiRichiudePerdendoIlPrimo() {
        val p = vai("/passi")
        tocca(p, "nome")
        aspetta("il campo è scelto") { js(p, "document.activeElement.id") == "\"nome\"" }
        telefono.sendStringSync("emma")
        SystemClock.sleep(3_000)
        tocca(p, "avanti")
        SystemClock.sleep(3_000)
        sulPrimo { servizi.navigazione.allaBase() }
        SystemClock.sleep(1_000)
        sulPrimo { pagine.mancaMemoria() }
        SystemClock.sleep(4_000)
        assertEquals("resta aperta", listOf(p), aperte())
    }

    @Test
    fun r4_unFileApertoDaFuoriNonLasciaUnaPaginaBianca() {
        val p = sulPrimo { pagine.apri("$sito/file9.bin") }
        aspetta("la domanda") { p.avvisi.value.any { "file9.bin" in it.testo } }
        rispondi(p, "No")
        SystemClock.sleep(2_000)
        assertTrue(comeStanno(), aperte().isEmpty())
    }

    @Test
    fun r5_unToccoValePerUnFileSolo() {
        val p = vai("/scarica")
        tocca(p, "uno")
        aspetta("chiede per gli altri") { p.avvisi.value.any { "Vuole scaricare" in it.testo } }
    }

    @Test
    fun r6_ricaricaERispostoNoIlCaricamentoFinisce() {
        val p = vai("/ordine")
        tocca(p, "manda")
        aspetta("fatto") { p.indirizzo.endsWith("/fatto") && p.pronta() }
        sulPrimo { p.ricarica() }
        aspetta("la domanda") { p.avvisi.value.isNotEmpty() }
        rispondi(p, "No")
        aspetta("il caricamento è finito") { p.come.value.quanto == null }
    }

    @Test
    fun r7_apriLoStessoApreIlSitoDellErrore() {
        val p = vai("/cambia")
        tocca(p, "dritto")
        aspetta("l'errore") { p.come.value.errore != null }
        SystemClock.sleep(9_000)
        val errore = p.come.value.errore
        assertEquals("la barra e l'errore parlano dello stesso sito. ${comeStanno()}", (errore as? Errore.NonSicuro)?.indirizzo ?: p.indirizzo, p.indirizzo)
    }

    private companion object {
        /** Un certificato inventato, intestato a un sito che non esiste. */
        const val CHIAVE = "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"
    }
}
