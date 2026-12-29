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

private val Mandate = DomandeFinte()

class FiloGiro2 : FiloApp() {
    override val elenco = listOf(
        Casa.senzaAvvio(), Ricerca, Browser,
        object : Area {
            override val nome = "domande_finte"
            override fun domande(servizi: Servizi) = Mandate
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
        Mandate.mandate.clear()
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
    }

    @After
    fun ferma() = app.ferma()

    private fun gira(volte: Int = 20) = repeat(volte) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); schermo.waitForIdle(); Thread.sleep(10) }
    private fun testi() = schermo.onAllNodes(hasText("", substring = true)).fetchSemanticsNodes().mapNotNull { n -> n.config.getOrNull(SemanticsProperties.Text)?.joinToString { it.text }?.take(90) }

    private fun scrivi(frase: String) {
        barra.performClick()
        barra.performTextClearance()
        barra.performTextInput(frase)
        gira()
    }

    @Test
    fun `r un indirizzo di settecento lettere si apre e non parte come domanda`() {
        val indirizzo = "https://negozio.it/ordine?token=" + "a1b2c3d4".repeat(85)
        scrivi(indirizzo)
        val visti = testi()
        barra.performImeAction()
        gira()
        assertEquals("righe $visti, mandate ${Mandate.mandate.size}", indirizzo, pezzi.pagine.inCima()?.indirizzo)
        assertEquals(0, Mandate.mandate.size)
    }

    @Test
    fun `r con un errore di battitura si trova la pagina di ieri`() {
        runBlocking {
            servizi.archivio.pagine().metti(RigaPagina(1, 1, "2026-12-14", "https://ricambi.it/1", "ricambi.it", "Caldaia a condensazione", "Il codice d'errore E07 vuol dire fiamma assente. Balcone."))
        }
        gira(90)
        val esiti = listOf("caldia", "balcnoe", "codcie errore", "condesazione").associateWith { scrivi(it); testi() }
        assertTrue("$esiti", esiti.values.all { v -> v.any { "Caldaia a condensazione" in it } })
    }
}
