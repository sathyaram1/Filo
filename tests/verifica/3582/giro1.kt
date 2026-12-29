package red.filo.app.aree.browser

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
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
import red.filo.app.comune.archivio.RigaPagina
import red.filo.app.comune.contratti.CosaNelFilo

/** Ciò che dice ogni pagina, e ciò che si è scritto nel suo modulo. */
private val Testi = mutableMapOf<String, String>()
private val Campi = mutableMapOf<String, String>()

@Implements(WebView::class)
class VistaDelGiro : ShadowWebView() {
    @RealObject private lateinit var vera: WebView
    private val storia = mutableListOf<String>()

    @Implementation
    override fun loadUrl(url: String) {
        super.loadUrl(url)
        vai(url)
    }

    /** Come un link, o come un altro sito che cambia dove sta questa finestra. */
    fun vai(url: String) { storia += url; arriva(url) }

    private fun arriva(url: String) {
        Handler(Looper.getMainLooper()).post {
            if (wasDestroyCalled()) return@post
            vera.webViewClient.doUpdateVisitedHistory(vera, url, false)
            vera.webViewClient.onPageCommitVisible(vera, url)
            vera.webViewClient.onPageFinished(vera, url)
        }
    }

    @Implementation override fun canGoBack() = storia.size > 1
    @Implementation override fun goBack() { storia.removeAt(storia.lastIndex); arriva(storia.last()) }
    @Implementation override fun getHitTestResult(): WebView.HitTestResult = Shadow.newInstanceOf(WebView.HitTestResult::class.java)

    @Implementation
    override fun evaluateJavascript(script: String, poi: ValueCallback<String>?) {
        val dove = storia.lastOrNull()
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
class VerificaGiro1 {
    private fun conPagine(prova: suspend Banco.(Browser.Pezzi) -> Unit) = conBanco {
        spegni()
        inPiu = listOf(Browser)
        accendi()
        servizi.impostazioni.scrivi(Browser.BLOCCA, false)
        try {
            prova(Browser.di(servizi))
        } finally {
            // Chi sta sul filo principale si ferma solo se il filo principale gira: chiudendo, il banco lo tiene.
            servizi.ambito.coroutineContext[Job]!!.cancel()
            repeat(50) { shadowOf(Looper.getMainLooper()).idle(); delay(10) }
        }
    }

    private suspend fun Banco.apri(p: Browser.Pezzi, indirizzo: String, testo: String): Pagina {
        Testi[indirizzo] = testo
        val pagina = p.pagine.apri(indirizzo)
        aspetta("$indirizzo aperta") { pagina.come.value.disegnata && pagina.come.value.quanto == null }
        return pagina
    }

    private fun finta(pagina: Pagina) = Shadow.extract<VistaDelGiro>(pagina.vista.value!!)

    /** Passano due secondi, e ciò che Filo stava aspettando succede. */
    private suspend fun passa() = repeat(40) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); delay(10) }

    @Test
    fun `r1 una finestra riempita dal sito che l'ha aperta non dice l'indirizzo della banca`() = conPagine { p ->
        val pagina = apri(p, "https://www.intesasanpaolo.com/", "La banca vera")
        finta(pagina).vai("about:blank")
        passa()
        assertFalse("la barra dice ${pagina.come.value}", "intesasanpaolo" in pagina.indirizzo)
    }

    @Test
    fun `r2 un modulo a metà lasciato con Indietro si ritrova`() = conPagine { p ->
        val modulo = "https://scuola.it/mensa"
        val pagina = apri(p, "https://scuola.it/", "La scuola")
        Testi[modulo] = "Iscrizione mensa"
        Campi[modulo] = "Emma"
        finta(pagina).vai(modulo)
        passa()
        suspend fun aMeta() = servizi.archivio.pagine().aMeta().first().map { it.indirizzo }
        assertEquals("salvato mentre si scrive", listOf(modulo), aMeta())
        val ora = SystemClock.uptimeMillis()
        for (azione in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) pagina.vista.value!!.onTouchEvent(MotionEvent.obtain(ora, ora, azione, 50f, 50f, 0))
        assertTrue(pagina.indietro())
        passa()
        assertEquals("https://scuola.it/", pagina.indirizzo)
        assertEquals("ciò che si era scritto si ritrova", listOf(modulo), aMeta())
    }

    @Test
    fun `r3 chiedendo di quattro annunci visti il modello ha davanti ciò che dicono`() = conPagine { p ->
        val annunci = (1..4).map { n ->
            RigaPagina(id = n.toLong(), quando = n.toLong(), giorno = "2026-12-14", indirizzo = "https://affitti.it/$n", sito = "affitti.it", titolo = "Annuncio $n", testo = "Bilocale, canone mensile ${600 + n} euro")
        }
        annunci.forEach { servizi.archivio.pagine().metti(it) }
        val allegati = annunci.map { p.mosse.menuDi(it.id, it.titolo, it.indirizzo).cosa!!.allegato }
        chiediEAspetta("quale costa meno al mese?", *allegati.toTypedArray())
        val mandato = server.richieste.first().getJSONArray("messages").toString()
        assertTrue(mandato, (1..4).all { "canone mensile ${600 + it} euro" in mandato })
    }

    @Test
    fun `r4 il testo di una banca non riparte con le domande dopo, fatte a pagina chiusa`() = conPagine { p ->
        val pagina = apri(p, "https://www.intesasanpaolo.com/conto", "Saldo 1234 euro")
        servizi.bozza.scrivi("quanto ho?")
        p.sullaPagina.chiedi(pagina, servizi.bozza)
        aspetta("chiede") { pagina.avvisi.value.any { a -> a.risposte.any { it.testo == "Manda" } } }
        pagina.avvisi.value.first { a -> a.risposte.any { it.testo == "Manda" } }.risposte.first().alTocco()
        aspetta("la prima domanda") { server.richieste.size == 1 && cose().any { it is CosaNelFilo.Risposta } }
        fermo()
        assertTrue("la prima ce l'ha", "Saldo 1234" in server.richieste[0].toString())
        p.pagine.scorda(pagina)
        chiediEAspetta("che tempo fa domani?")
        assertEquals(2, server.richieste.size)
        assertFalse("il saldo è ripartito", "Saldo 1234" in server.richieste[1].toString())
    }

    /** Di un link di posta la vista dà tutto ciò che segue «mailto:», oggetto compreso: visto sul telefono finto. */
    @Test
    fun `r6 il tocco su un indirizzo di posta con l'oggetto è riconosciuto`() {
        assertTrue(stessoLink("info@scuola.it?subject=Iscrizione", "mailto:info@scuola.it?subject=Iscrizione"))
    }

    @Test
    fun `r9 un numero di carta non parte nemmeno con un altro numero accanto`() {
        for (testo in listOf("4111 1111 1111 1111 12/28", "4111 1111 1111 1111 123", "Carta 1 4111 1111 1111 1111", "4111.1111.1111.1111", "4111\u00a01111\u00a01111\u00a01111"))
            assertFalse(testo, "1111" in senzaCarte(testo))
        assertEquals("un numero che non è una carta resta", "Ordine 1234 5678 9012 3456", senzaCarte("Ordine 1234 5678 9012 3456"))
    }

    @Test
    fun `r13 un apparecchio di casa si apre senza protezione, come sul PC`() {
        assertEquals(listOf("http://nas.local/", "http://fritz.box/"), listOf("nas.local", "fritz.box").map(::indirizzoScritto))
    }
}
