package red.filo.app.aree.browser

import android.os.Handler
import android.os.Looper
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.annotation.RealObject
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowWebView
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.contratti.CosaNelFilo

private const val TESTO6 = "La mappa dei bilocali con la balconata"
private var Scritto6 = ""
private var Ferma6 = false

@Implements(WebView::class)
class Vista6 : ShadowWebView() {
    @RealObject private lateinit var vera: WebView
    private var dove: String? = null

    @Implementation override fun loadUrl(url: String) { super.loadUrl(url); arriva(url) }
    @Implementation override fun reload() { if (!Ferma6) arriva(dove!!) }
    @Implementation override fun getUrl(): String? = dove
    @Implementation override fun canGoBack() = false
    @Implementation override fun getHitTestResult(): WebView.HitTestResult = Shadow.newInstanceOf(WebView.HitTestResult::class.java)

    /** `history.replaceState`: la pagina è la stessa, e Android dice solo l'indirizzo nuovo. */
    fun riscrive(url: String) { dove = url; vera.webViewClient.doUpdateVisitedHistory(vera, url, false) }

    private fun arriva(url: String) {
        dove = url
        Handler(Looper.getMainLooper()).post {
            if (wasDestroyCalled()) return@post
            vera.webViewClient.onPageStarted(vera, url, null)
            vera.webViewClient.doUpdateVisitedHistory(vera, url, false)
            vera.webViewClient.onPageCommitVisible(vera, url)
            vera.webViewClient.onPageFinished(vera, url)
        }
    }

    @Implementation
    override fun evaluateJavascript(script: String, poi: ValueCallback<String>?) {
        val risposta = when {
            script == Sonda.STATO -> JSONObject.quote(
                JSONObject().put("password", false).put("y", 0).put("frase", "").put("lettere", TESTO6.length)
                    .put("campi", JSONArray(listOfNotNull(Scritto6.ifEmpty { null }).map { JSONObject().put("k", "INPUT|text|nome||0").put("v", it) })).toString(),
            )
            script == Sonda.TESTO -> JSONObject.quote(TESTO6)
            else -> "null"
        }
        Handler(Looper.getMainLooper()).post { poi?.onReceiveValue(risposta) }
    }
}

/** Le chiamate sono quelle viste sul telefono finto. */
@RunWith(AndroidJUnit4::class)
@Config(shadows = [Vista6::class])
class VerificaGiro6 {
    @Before
    fun prepara() { Scritto6 = ""; Ferma6 = false }

    private fun conPagina(prova: suspend Banco.(Browser.Pezzi, Pagina) -> Unit) = conBanco {
        spegni()
        inPiu = listOf(Browser)
        accendi()
        servizi.impostazioni.scrivi(Browser.BLOCCA, false)
        val p = Browser.di(servizi)
        val pagina = p.pagine.apri("https://case.it/mappa")
        aspetta("aperta") { pagina.come.value.disegnata && pagina.come.value.quanto == null }
        passa()
        prova(p, pagina)
    }

    private suspend fun passa() = repeat(40) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); delay(10) }

    private suspend fun riscrive(pagina: Pagina, dove: String) {
        Shadow.extract<Vista6>(pagina.vista.value!!).riscrive("https://case.it/mappa?$dove")
        pagina.vista.value!!.let { v -> (v as Vista).dita.qualcosaECambiato() }
        passa()
    }

    @Test
    fun `r1 una pagina che riscrive il suo indirizzo resta una`() = conPagina { _, pagina ->
        for (i in 1..4) riscrive(pagina, "zoom=$i")
        val viste = servizi.archivio.pagine().ultime(50).first().map { it.indirizzo }
        assertEquals("$viste", 1, viste.size)
    }

    @Test
    fun `r1 la risposta su ciò che si legge resta in vista`() = conPagina { p, pagina ->
        servizi.bozza.scrivi("quanti bilocali ci sono?")
        p.sullaPagina.chiedi(pagina, servizi.bozza)
        aspetta("la risposta") { cose().any { it is CosaNelFilo.Risposta } }
        fermo()
        passa()
        assertNotNull("c'è", pagina.risposta.value)
        riscrive(pagina, "zoom=1")
        assertNotNull("la pagina è la stessa, e la risposta se n'è andata", pagina.risposta.value)
    }

    @Test
    fun `r2 dopo aver rinunciato a ricaricare ciò che si scrive si salva ancora`() = conPagina { _, pagina ->
        suspend fun salvato() = servizi.archivio.pagine().campi(pagina.id)?.campi.orEmpty()
        Scritto6 = "emma"
        (pagina.vista.value as Vista).dita.qualcosaECambiato()
        passa()
        assertTrue("salvato la prima volta", "emma" in salvato())
        // «Resta»: la pagina rimane com'è, e non arriva niente.
        Ferma6 = true
        pagina.ricarica()
        passa()
        pagina.carica(100)
        Scritto6 = "emma rossi"
        (pagina.vista.value as Vista).dita.qualcosaECambiato()
        passa()
        assertTrue("salvato: ${salvato()}", "emma rossi" in salvato())
    }
}
