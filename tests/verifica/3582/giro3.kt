package red.filo.app.aree.browser

import android.os.Handler
import android.os.Looper
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.annotation.RealObject
import org.robolectric.shadows.ShadowWebView
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.archivio.RigaCampi
import red.filo.app.comune.archivio.RigaPagina

/** Un sito rifatto: il modulo di prima non c'è più, e nemmeno il passaggio che si leggeva. */
@Implements(WebView::class)
class VistaRifatta : ShadowWebView() {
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
        val risposta = when {
            script == Sonda.STATO -> JSONObject.quote("""{"y":0,"frase":"","lettere":30,"campi":[]}""")
            script == Sonda.TESTO -> "\"Il sito è stato rifatto\""
            "dati.forEach" in script -> "\"0\""
            "var g = Array" in script -> "\"no\""
            else -> "null"
        }
        Handler(Looper.getMainLooper()).post { poi?.onReceiveValue(risposta) }
    }
}

@RunWith(AndroidJUnit4::class)
@Config(shadows = [VistaRifatta::class])
class VerificaGiro3 {
    private suspend fun passa() = repeat(120) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); delay(10) }

    private fun prova(y: Int, campi: List<Campo>, file: Int, controlla: suspend Banco.(Pagina, List<String>) -> Unit) = conBanco {
        spegni()
        inPiu = listOf(Browser)
        accendi()
        servizi.impostazioni.scrivi(Browser.BLOCCA, false)
        val pagine = Browser.di(servizi).pagine
        servizi.archivio.pagine().metti(RigaPagina(9, ora, "2026-12-14", "https://scuola.it/mensa", "scuola.it", "Iscrizione mensa", "Iscrizione", Punto(y, "Dati della bambina o del bambino", 40).inTesto()))
        servizi.archivio.pagine().mettiCampi(RigaCampi(9, ora, campiInTesto(campi, file)))
        pagine.ambito.launch { pagine.ritrova("9") }
        aspetta("riaperta") { "9" in pagine.aperte.value }
        val pagina = pagine.aperte.value.getValue("9")
        passa()
        controlla(pagina, pagina.avvisi.value.map { it.testo })
    }

    private val scritto = listOf(Campo("INPUT|text|nome||0", "Emma Rossi, allergica alle arachidi"))

    @Test
    fun `r3 ciò che non si è potuto rimettere si può copiare, in cima alla pagina`() = prova(0, scritto, 0) { _, avvisi ->
        assertTrue("$avvisi", avvisi.any { "Copialo" in it })
    }

    @Test
    fun `r3 ciò che non si è potuto rimettere si può copiare, anche se si era più in basso`() = prova(900, scritto, 0) { pagina, avvisi ->
        pagina.togli(Pagina.RIMESSO)
        pagina.siVede()
        passa()
        assertTrue("$avvisi, salvato dopo averlo mandato via: ${servizi.archivio.pagine().campi(9)?.campi}", avvisi.any { "Copialo" in it })
    }

    @Test
    fun `r3 la foto da allegare di nuovo si legge, anche se si era più in basso`() = prova(900, emptyList(), 1) { _, avvisi ->
        assertTrue("$avvisi", avvisi.any { "La foto va allegata di nuovo" in it })
    }
}
