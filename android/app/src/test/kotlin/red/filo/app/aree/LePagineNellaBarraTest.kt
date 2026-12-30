package red.filo.app.aree

import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.Duration
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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
import red.filo.app.aree.browser.Browser
import red.filo.app.aree.browser.Sonda
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.filo.IlFilo
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio
import red.filo.app.finti.DomandeFinte

private val Mandate = DomandeFinte()

class ConLePagine : FiloApp() {
    override val elenco = listOf(
        Casa.senzaAvvio(), Ricerca, IlFilo, Browser,
        object : Area {
            override val nome = "domande_finte"
            override fun domande(servizi: Servizi) = Mandate
        },
    )
}

/** Un sito inventato. [campi]: ciò che si è scritto nel suo modulo. */
private class Sito(val titolo: String, val testo: String, val password: Boolean = false, val campi: Map<String, String> = emptyMap(), val scesi: Int = 0)

private val Siti = mutableMapOf<String, Sito>()

/** Gli script che riportano la pagina dov'era, com'erano stati lanciati. */
private val Rimessi = mutableListOf<String>()

/** Sul computer nessuna pagina si carica davvero: qui arriva quella di [Siti], e risponde agli script di Filo. */
@Implements(WebView::class)
class VistaFinta : ShadowWebView() {
    @RealObject
    private lateinit var vera: WebView
    private var dove = ""

    @Implementation
    override fun loadUrl(url: String) {
        super.loadUrl(url)
        dove = url
        Handler(Looper.getMainLooper()).post {
            if (wasDestroyCalled()) return@post
            val cliente = vera.webViewClient
            cliente.doUpdateVisitedHistory(vera, url, false)
            vera.webChromeClient?.onReceivedTitle(vera, Siti.getValue(url).titolo)
            cliente.onPageCommitVisible(vera, url)
            cliente.onPageFinished(vera, url)
        }
    }

    @Implementation
    override fun evaluateJavascript(script: String, poi: ValueCallback<String>?) {
        val sito = Siti[dove]
        val risposta = when {
            sito == null -> null
            script == Sonda.STATO -> JSONObject.quote(
                JSONObject().put("password", sito.password).put("y", sito.scesi).put("frase", if (sito.scesi > 0) "Il paragrafo che leggevo" else "").put("lettere", sito.testo.length)
                    .put("campi", JSONArray(sito.campi.map { JSONObject().put("k", it.key).put("v", it.value) })).toString(),
            )
            script == Sonda.TESTO -> JSONObject.quote(sito.testo)
            "scrollTo" in script -> "\"si\"".also { Rimessi += script }
            "dati.forEach" in script -> "\"1\"".also { Rimessi += script }
            else -> null
        }
        Handler(Looper.getMainLooper()).post { poi?.onReceiveValue(risposta ?: "null") }
    }
}

/** Una pagina aperta, lasciata e ritrovata dalla barra vera, e ciò che di lei parte verso il modello. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConLePagine::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [VistaFinta::class])
class LePagineNellaBarraTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app get() = schermo.activity.application as FiloApp
    private val servizi get() = app.servizi
    private val pagine get() = Browser.di(servizi).pagine
    private val barra get() = schermo.onNode(hasSetTextAction())

    @Before
    fun prepara() {
        Siti.clear()
        Rimessi.clear()
        Mandate.mandate.clear()
        // Le liste vere stanno in rete.
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
    }

    @After
    fun ferma() = app.ferma()

    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
    /** Il tempo del telefono finto va avanti solo da qui: la pagina si guarda un secondo dopo l'ultimo gesto. */
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); vero() }
    private fun tocca(testo: String) {
        aspetta("«$testo»") { siVede(testo) }
        schermo.onNode(hasText(testo, substring = true)).performClick()
    }

    private fun salvata(indirizzo: String) = runBlocking { servizi.archivio.pagine().conIndirizzo(indirizzo) }

    /** Aperta, letta e lasciata: si torna alla casa. */
    private fun visita(indirizzo: String, sito: Sito) {
        Siti[indirizzo] = sito
        Browser.apri(servizi, indirizzo)
        aspetta("$indirizzo fra le pagine viste") { salvata(indirizzo)?.titolo == sito.titolo && (sito.campi.isEmpty() || runBlocking { servizi.archivio.pagine().campi(salvata(indirizzo)!!.id) } != null) }
    }

    private fun aCasa() {
        schermo.runOnUiThread { servizi.navigazione.allaBase() }
        aspetta("la casa") { pagine.aperte.value.values.none { it.davanti } }
    }

    private fun scrivi(frase: String) {
        barra.performClick()
        barra.performTextClearance()
        barra.performTextInput(frase)
    }

    @Test
    fun `una pagina richiusa si ritrova scrivendo una sua parola, allo stesso punto, e un modulo a metà non si richiude`() {
        visita("https://affitti.it/3", Sito("Bilocale in centro", "Due stanze con balcone grande", scesi = 700))
        visita("https://scuola.it/mensa", Sito("Iscrizione mensa", "Dati del bambino", campi = mapOf("INPUT|text|nome||0" to "Emma")))
        aCasa()
        schermo.runOnUiThread { pagine.mancaMemoria() }
        aspetta("resta solo il modulo") { pagine.aperte.value.values.map { it.indirizzo } == listOf("https://scuola.it/mensa") }

        scrivi("balcone")
        tocca("Bilocale in centro")
        aspetta("allo stesso punto") { Rimessi.any { "Il paragrafo che leggevo" in it } }

        // Android chiude Filo: il modulo non è più aperto, ma ciò che c'era scritto torna.
        aCasa()
        schermo.runOnUiThread { pagine.aperte.value.values.forEach(pagine::scorda) }
        barra.performTextClearance()
        tocca("Iscrizione mensa · a metà")
        aspetta("il testo torna nei campi") { Rimessi.any { "Emma" in it } && siVede("Ho rimesso il testo") }
    }

    @Test
    fun `tolta dal filo una pagina non si trova più, e «Rimetti» la riporta con ciò che si era scritto`() {
        val mensa = "https://scuola.it/mensa"
        visita(mensa, Sito("Iscrizione mensa", "Dati del bambino", campi = mapOf("INPUT|text|nome||0" to "Emma")))
        val id = salvata(mensa)!!.id
        aCasa()
        scrivi("bambino")
        aspetta("il risultato") { siVede("Iscrizione mensa") }
        schermo.onNode(hasText("Iscrizione mensa", substring = true)).performTouchInput { longClick() }
        tocca("Togli dal filo")
        aspetta("tolta, coi campi") { runBlocking { servizi.archivio.pagine().run { leggi(id) == null && campi(id) == null } } }
        tocca("Pagina tolta · Rimetti")
        aspetta("tornata") { runBlocking { servizi.archivio.pagine().run { leggi(id)?.testo == "Dati del bambino" && "Emma" in campi(id)?.campi.orEmpty() } } }
    }

    @Test
    fun `su una pagina delicata il testo parte solo dopo il sì, e con il no la frase resta`() {
        val banca = "https://www.intesasanpaolo.com/conto"
        visita(banca, Sito("Il mio conto", "Saldo 1234 euro, carta 4111 1111 1111 1111"))
        aspetta("il sito sulla barra") { siVede("intesasanpaolo.com") }
        assertEquals("di una banca si tengono solo titolo e indirizzo", "", salvata(banca)!!.testo)

        fun chiedi() { scrivi("quanto ho sul conto?"); tocca("Chiedi su questa pagina"); aspetta("chiede prima") { siVede("Per rispondere mando il testo") } }
        chiedi()
        schermo.onNode(hasText("No")).performClick()
        aspetta("la domanda se ne va") { !siVede("Per rispondere mando il testo") }
        assertEquals("quanto ho sul conto?", servizi.bozza.contenuto.value.testo)
        assertTrue("niente è partito", Mandate.mandate.isEmpty())

        chiedi()
        schermo.onNode(hasText("Manda")).performClick()
        aspetta("parte") { Mandate.mandate.size == 1 }
        val mandato = File(android.net.Uri.parse((Mandate.mandate.single().allegati.single() as Allegato.File).indirizzo).path!!).readText()
        assertTrue(mandato, "Saldo 1234 euro" in mandato && "4111" !in mandato)

        // Nel filo si conta e non si nomina; un'altra pagina invece sì.
        aspetta("nel filo") { gruppi() == listOf("1 pagina") }
        visita("https://affitti.it/3", Sito("Bilocale in centro", "Balcone"))
        aspetta("nel filo") { gruppi() == listOf("2 pagine, fra cui Bilocale in centro") }
    }

    private fun gruppi() = runBlocking { servizi.filo.cerca("pagina", 10) + servizi.filo.cerca("pagine", 10) }.mapNotNull { (it.cosa as? CosaNelFilo.Gruppo)?.titolo }

    @Test
    fun `un sito non protetto lo dice sulla barra, e un indirizzo scritto ci va`() {
        visita("http://vecchio.it/", Sito("La tua banca", "Benvenuto"))
        aspetta("il sito vero e non il titolo") { siVede("Non sicura · vecchio.it") }
        assertFalse(siVede("La tua banca"))
        Siti["https://affitti.it/"] = Sito("Affitti", "Case")
        scrivi("affitti.it")
        tocca("Vai a affitti.it")
        aspetta("ci va") { pagine.inCima()?.indirizzo == "https://affitti.it/" && siVede("affitti.it") }
        assertNull(pagine.inCima()!!.come.value.errore)

        // I link di accesso e di conferma sono lunghi, e dentro hanno una chiave: non è mai una domanda.
        val lungo = "https://negozio.it/ordine?token=" + "a1b2c3d4".repeat(85)
        Siti[lungo] = Sito("Il tuo ordine", "In arrivo")
        aCasa()
        schermo.runOnUiThread { servizi.bozza.scrivi(lungo) }
        aspetta("la sua riga") { siVede("Vai a negozio.it") }
        barra.performImeAction()
        aspetta("si apre") { pagine.inCima()?.indirizzo == lungo }
        assertTrue(Mandate.mandate.isEmpty())
    }

    @Test
    fun `un link toccato dentro Filo si apre nel browser di Filo`() {
        Siti["https://museo.it/orari"] = Sito("Orari", "Dalle 9 alle 18")
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Risposta("[orari del museo](https://museo.it/orari)", finita = true)) }
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("la risposta") { siVede("orari del museo") }
        schermo.onNodeWithText("orari del museo", useUnmergedTree = true).performTouchInput { click(Offset(4f, 8f)) }
        aspetta("dalla risposta") { pagine.inCima()?.indirizzo == "https://museo.it/orari" }

        // Il QR, la mappa e le altre parti passano di qui.
        Siti["https://museo.it/"] = Sito("Il museo", "Benvenuti")
        schermo.runOnUiThread { servizi.contesto.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://museo.it/")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        aspetta("dal resto di Filo") { pagine.inCima()?.indirizzo == "https://museo.it/" }
        assertNull("fuori da Filo", shadowOf(app).nextStartedActivity)
    }
}
