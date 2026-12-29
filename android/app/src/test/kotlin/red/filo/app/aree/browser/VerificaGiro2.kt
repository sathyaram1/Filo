package red.filo.app.aree.browser

import android.os.Handler
import android.os.Looper
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlin.system.measureTimeMillis
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.annotation.RealObject
import org.robolectric.shadows.ShadowWebView
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaPagina
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio
import red.filo.app.finti.DomandeFinte

private val MandateGiro2 = DomandeFinte()

class FiloGiro2 : FiloApp() {
    override val elenco = listOf(
        Casa.senzaAvvio(), Ricerca, Browser,
        object : Area {
            override val nome = "domande_finte"
            override fun domande(servizi: Servizi) = MandateGiro2
        },
    )
}

@Implements(WebView::class)
class VistaGiro2 : ShadowWebView() {
    @RealObject private lateinit var vera: WebView

    @Implementation
    override fun loadUrl(url: String) {
        super.loadUrl(url)
        Handler(Looper.getMainLooper()).post {
            if (wasDestroyCalled()) return@post
            vera.webViewClient.doUpdateVisitedHistory(vera, url, false)
            vera.webViewClient.onPageCommitVisible(vera, url)
            vera.webViewClient.onPageFinished(vera, url)
        }
    }

    @Implementation
    override fun evaluateJavascript(script: String, poi: ValueCallback<String>?) {
        Handler(Looper.getMainLooper()).post { poi?.onReceiveValue("null") }
    }
}

/** Verifica di #3582, giro 2. */
@RunWith(AndroidJUnit4::class)
@Config(application = FiloGiro2::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [VistaGiro2::class])
class VerificaGiro2 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val app get() = schermo.activity.application as FiloApp
    private val servizi get() = app.servizi
    private val pezzi get() = Browser.di(servizi)
    private val barra get() = schermo.onNode(hasSetTextAction())

    @Before
    fun prepara() {
        MandateGiro2.mandate.clear()
        app.getSharedPreferences("browser_siti", 0).edit().clear().commit()
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
    }

    @After
    fun ferma() = app.ferma()

    private fun gira(volte: Int = 20) = repeat(volte) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); schermo.waitForIdle(); Thread.sleep(10) }
    private fun testi() = schermo.onAllNodes(hasText("", substring = true)).fetchSemanticsNodes().mapNotNull { n -> n.config.getOrNull(SemanticsProperties.Text)?.joinToString { it.text }?.take(90) }

    /** Ciò che si scrive e Invio: dove si arriva. */
    private fun invio(frase: String): String {
        barra.performClick()
        barra.performTextClearance()
        barra.performTextInput(frase)
        gira()
        val visti = testi()
        barra.performImeAction()
        gira()
        return "pagina=${pezzi.pagine.inCima()?.indirizzo?.take(60)} mandate=${MandateGiro2.mandate.size} righe=$visti"
    }

    private fun lungo(n: Int) = "https://negozio.it/ordine?token=" + "a1b2c3d4".repeat(n / 8)

    @Test
    fun `r un indirizzo lungo si apre`() {
        val corto = invio(lungo(300))
        assertTrue(corto, "pagina=https://negozio.it" in corto)
        schermo.runOnUiThread { pezzi.pagine.aperte.value.values.forEach(pezzi.pagine::scorda); servizi.navigazione.allaBase() }
        gira()
        val esito = invio(lungo(700))
        assertTrue(esito, "pagina=https://negozio.it" in esito)
    }

    @Test
    fun `r cosa succede a frasi strane`() {
        val esiti = listOf("affitti.it", "AFFITTI.IT", "affitti,it", "192.168.1.1", "localhost:3000", "http://vecchio.it", "javascript:alert(1)", "file:///data/data/red.filo.app/databases/filo.db", "content://red.filo.app.condivisi/x", "<b>ciao</b>", "https://", "comune.lodi.it/orari uffici", "3.5", "file.pdf", "mario@posta.it", "www.affitti", "città.it", "data:text/html,<h1>x</h1>", "intent://x#Intent;end", "🙂").map { f ->
            "$f -> " + runCatching { indirizzoScritto(f) }
        }
        assertEquals("", esiti.joinToString("\n"))
    }

    @Test
    fun `r tremila pagine si cercano in un decimo di secondo`() {
        val dao = servizi.archivio.pagine()
        val parole = ("balcone cucina affitto bilocale cortile piano ascensore riscaldamento autonomo spese condominio centro metro fermata scuola parco vista mare terrazzo " +
            "camera bagno doccia vasca finestra porta muro tetto cantina garage posto auto moto bici").split(' ')
        val caso = java.util.Random(4)
        runBlocking {
            for (i in 1..3000) dao.metti(RigaPagina(i.toLong(), i.toLong(), "2026-12-14", "https://sito$i.it/p", "sito$i.it", "Titolo $i ${parole[caso.nextInt(parole.size)]}", (1..700).joinToString(" ") { parole[caso.nextInt(parole.size)] + if (caso.nextInt(9) == 0) "$it" else "" }))
        }
        gira(10)
        val tempi = listOf("b", "ba", "balcone", "balcnoe", "affitto centro", "xyzzy", "riscaldamneto").map { f ->
            runBlocking { pezzi.mosse.cerca(f) }
            f to (1..5).map { measureTimeMillis { runBlocking { pezzi.mosse.cerca(f) } } }.sorted()[2]
        }
        assertTrue("$tempi", tempi.all { it.second <= 1 })
    }

    @Test
    fun `r le voci del menu in incognito`() {
        lateinit var p: Pagina
        schermo.runOnUiThread { p = pezzi.pagine.apri("https://regali.it/", incognito = true) }
        gira()
        val voci = p.comandi().map { it.testo }
        p.comandi().find { "pubblicità" in it.testo }?.alTocco?.invoke()
        gira()
        schermo.runOnUiThread { pezzi.pagine.chiudiLIncognito() }
        gira()
        assertEquals("$voci", emptySet<String>(), pezzi.pagine.siti.conPubblicita())
    }
}
