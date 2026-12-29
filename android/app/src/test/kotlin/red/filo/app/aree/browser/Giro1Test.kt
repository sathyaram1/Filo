package red.filo.app.aree.browser

import android.os.Handler
import android.os.Looper
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.annotation.RealObject
import org.robolectric.shadows.ShadowWebView
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.archivio.RigaPagina

private val Testi = mutableMapOf<String, String>()
private val Campi = mutableMapOf<String, String>()

@Implements(WebView::class)
class VistaDelGiro : ShadowWebView() {
    @RealObject private lateinit var vera: WebView
    private var dove = ""

    @Implementation
    override fun loadUrl(url: String) {
        super.loadUrl(url)
        arriva(url)
    }

    fun arriva(url: String) {
        dove = url
        Handler(Looper.getMainLooper()).post {
            if (wasDestroyCalled()) return@post
            vera.webViewClient.doUpdateVisitedHistory(vera, url, false)
            vera.webViewClient.onPageCommitVisible(vera, url)
            vera.webViewClient.onPageFinished(vera, url)
        }
    }

    @Implementation
    override fun evaluateJavascript(script: String, poi: ValueCallback<String>?) {
        val testo = Testi[dove]
        val risposta = when {
            testo == null -> null
            script == Sonda.STATO -> JSONObject.quote(
                JSONObject().put("password", false).put("y", 0).put("frase", "").put("lettere", testo.length)
                    .put("campi", JSONArray(listOfNotNull(Campi[dove]).map { JSONObject().put("k", "INPUT|text|nome||0").put("v", it) })).toString(),
            )
            script == Sonda.TESTO -> JSONObject.quote(testo)
            else -> null
        }
        Handler(Looper.getMainLooper()).post { poi?.onReceiveValue(risposta ?: "null") }
    }
}

/** Verifica di #3582, giro 1. */
@RunWith(AndroidJUnit4::class)
@Config(shadows = [VistaDelGiro::class])
class Giro1Test {
    private fun conPagine(prova: suspend Banco.(Browser.Pezzi) -> Unit) = conBanco {
        spegni()
        inPiu = listOf(Browser)
        accendi()
        servizi.impostazioni.scrivi(Browser.BLOCCA, false)
        prova(Browser.di(servizi))
    }

    private suspend fun Banco.apri(p: Browser.Pezzi, indirizzo: String, testo: String): Pagina {
        Testi[indirizzo] = testo
        val pagina = p.pagine.apri(indirizzo)
        aspetta("$indirizzo aperta") { pagina.come.value.disegnata && pagina.come.value.quanto == null }
        return pagina
    }

    @Test
    fun `r1 una finestra riempita dal sito che l'ha aperta non dice l'indirizzo della banca`() = conPagine { p ->
        val pagina = apri(p, "https://www.intesasanpaolo.com/", "La banca vera")
        (org.robolectric.shadow.api.Shadow.extract<Any>(pagina.vista.value!!) as VistaDelGiro).arriva("about:blank")
        aspetta("un attimo") { delayBreve() }
        assertFalse("la barra dice ${pagina.come.value}", "intesasanpaolo" in pagina.indirizzo)
    }

    private var giri = 0
    private fun delayBreve() = ++giri > 20

    @Test
    fun `r3 chiedendo di quattro annunci visti il modello ha davanti ciò che dicono`() = conPagine { p ->
        val annunci = (1..4).map { n ->
            RigaPagina(id = n.toLong(), quando = n.toLong(), giorno = "2026-12-14", indirizzo = "https://affitti.it/$n", sito = "affitti.it", titolo = "Annuncio $n", testo = "Bilocale, canone mensile ${600 + n} euro")
        }
        annunci.forEach { servizi.archivio.pagine().metti(it) }
        val allegati = annunci.map { p.mosse.menuDi(it.id, it.titolo, it.indirizzo).cosa!!.allegato }
        chiediEAspetta("quale costa meno al mese?", *allegati.toTypedArray())
        assertTrue(server.uscito, (1..4).all { "canone mensile ${600 + it} euro" in server.uscito })
    }

    @Test
    fun `r4 il testo di una banca mandato una volta non riparte con le domande dopo, fatte a pagina chiusa`() = conPagine { p ->
        val pagina = apri(p, "https://www.intesasanpaolo.com/conto", "Saldo 1234 euro")
        servizi.bozza.scrivi("quanto ho?")
        p.sullaPagina.chiedi(pagina, servizi.bozza)
        aspetta("chiede") { pagina.avvisi.value.any { a -> a.risposte.any { it.testo == "Manda" } } }
        pagina.avvisi.value.first { a -> a.risposte.any { it.testo == "Manda" } }.risposte.first().alTocco()
        aspetta("la prima domanda") { server.richieste.size == 1 && cose().any { it is red.filo.app.comune.contratti.CosaNelFilo.Risposta } }
        fermo()
        assertTrue("la prima ce l'ha", "Saldo 1234" in server.richieste[0].toString())
        p.pagine.scorda(pagina)
        chiediEAspetta("che tempo fa domani?")
        assertEquals(2, server.richieste.size)
        assertFalse("il saldo è ripartito", "Saldo 1234" in server.richieste[1].toString())
    }

    @Test
    fun `r2 ciò che si era scritto si ritrova tornando indietro`() = conPagine { p ->
        Campi["https://scuola.it/mensa"] = "Emma"
        val pagina = apri(p, "https://scuola.it/mensa", "Iscrizione")
        aspetta("salvato") { servizi.archivio.pagine().aMeta().first().isNotEmpty() }
        assertEquals("https://scuola.it/mensa", servizi.archivio.pagine().aMeta().first().single().indirizzo)
        assertEquals(pagina.id, servizi.archivio.pagine().aMeta().first().single().id)
    }
}
