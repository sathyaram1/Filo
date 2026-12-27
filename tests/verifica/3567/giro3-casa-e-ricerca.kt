package red.filo.app.aree.ricerca

import android.app.Application
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.casa.Casa
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.mettiDaParte
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti

/** Per girare si copia in android/app/src/test/kotlin/red/filo/app/aree/ricerca/. La casa vera con la ricerca vera. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class Giro3InsiemeTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val nomi = listOf("Telefono", "Messaggi", "Fotocamera", "Internet", "Mappe finte", "Bussola", "Treni")
    private val installate = nomi.map { it.lowercase().replace(" ", "").let { p -> AppInstallata("finta.$p", "finta.$p.Principale", it) } }
    private lateinit var servizi: ServiziFinti
    private val cercatore get() = servizi.aree.risultati as Cercatore

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun accendi(colFilo: Boolean = false, scritte: List<CosaNelFilo> = emptyList()) {
        TelefonoDiProva(app).run { installate.forEach { installa(it.nome, it.pacchetto) } }
        val filo = object : Area {
            override val nome = "finta"
            override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
        }
        servizi = ServiziFinti(app, listOfNotNull(Casa, Ricerca, filo.takeIf { colFilo }), app = AppFinte(installate, installate.take(4).map { it.pacchetto }))
        runBlocking { scritte.forEach { servizi.filo.aggiungi(it) } }
        servizi.aree.avvia()
        val casa = servizi.aree.schermate.single { it.nome == Navigazione.CASA }
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
        installate.take(4).forEach { aspetta(it.nome) }
        attendi("la tabella") { cercatore.cheSiChiama("Mappe finte") != null }
        schermo.mainClock.advanceTimeBy(1_000)
    }

    private fun attendi(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun aspetta(testo: String) = attendi(testo) { schermo.onNodeWithText(testo).isDisplayed() }
    private val barra get() = schermo.onNode(hasSetTextAction())
    private fun indietro() = schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
    private fun esci() = schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED).let {}
    private fun rientra() { schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED); schermo.waitForIdle() }
    private fun scrivi(testo: String) {
        barra.performClick()
        barra.performTextInput(testo)
        attendi("i risultati di «$testo»") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
    }

    private fun scritte() = schermo.onAllNodes(SemanticsMatcher("ha un testo") { it.config.getOrNull(SemanticsProperties.Text) != null }, useUnmergedTree = true)
        .fetchSemanticsNodes().flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty().map { t -> t.text } }

    private fun inCasa(dove: String) {
        schermo.waitForIdle()
        assertEquals("$dove: la barra è vuota", "", servizi.bozza.contenuto.value.testo)
        schermo.onNodeWithText("Telefono").assertIsDisplayed()
        barra.assertIsNotFocused()
    }

    @Test
    fun `si cerca, si apre, si torna con le lettere, e indietro riporta alla casa`() {
        accendi()
        scrivi("mapp")
        schermo.onNodeWithText("Telefono").assertDoesNotExist()
        val prima = System.nanoTime()
        barra.performImeAction()
        println("GIRO3 invio in ${(System.nanoTime() - prima) / 1_000_000} ms")
        assertEquals("finta.mappefinte", shadowOf(app).nextStartedActivity?.component?.packageName)
        attendi("la casa lo sa") { "aperta finta.mappefinte" in servizi.app.chieste }
        inCasa("aperta")
        esci(); rientra()
        assertEquals("mapp", servizi.bozza.contenuto.value.testo)
        aspetta("Mappe finte")
        indietro()
        inCasa("indietro")
        barra.performClick()
        aspetta("Mappe finte")
        println("GIRO3 toccata la barra: ${scritte()}")
    }

    @Test
    fun `r1 toccata la barra vuota c'è «Tutte le app», e apre l'elenco`() {
        accendi()
        barra.performClick()
        schermo.waitForIdle()
        println("GIRO3 barra vuota toccata la prima volta: ${scritte()}")
        aspetta("Tutte le app")
        schermo.onNodeWithText("Tutte le app").performClick()
        aspetta("Bussola")
        barra.assertIsNotFocused()
    }

    @Test
    fun `cosa trascinata sulla barra, tutte le app, e ritorno alla ricerca dall'elenco`() {
        accendi()
        val strada = barra.fetchSemanticsNode().boundsInRoot.center - schermo.onNodeWithText("Messaggi").fetchSemanticsNode().boundsInRoot.center
        schermo.onNodeWithText("Messaggi").performTouchInput {
            down(center); advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100); repeat(20) { moveBy(strada / 20f, 16) }; up()
        }
        attendi("l'argomento") { servizi.bozza.contenuto.value.allegati == listOf(Allegato.Testo("Messaggi")) }
        aspetta("Chiedi a Filo")
        barra.assertIsFocused()
        indietro()
        inCasa("indietro con l'argomento")
        barra.performClick()
        aspetta("Allegati: 1")
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
        aspetta("Bussola")
        attendi("elenco") { servizi.navigazione.pila.value.last().schermata == Navigazione.TUTTE_LE_APP }
        barra.assertIsNotFocused()
        barra.performClick()
        schermo.waitForIdle()
        barra.assertIsFocused()
        aspetta("Tutte le app")
        assertEquals(Navigazione.CASA, servizi.navigazione.pila.value.last().schermata)
    }

    @Test
    fun `rA mandata una domanda senza chi risponde, lo si dice`() {
        accendi()
        scrivi("a che ora chiude la farmacia?")
        barra.performImeAction()
        attendi("nel filo") { servizi.filo.let { (it as red.filo.app.finti.FiloFinto).cose.isNotEmpty() } }
        schermo.waitForIdle()
        Thread.sleep(500)
        schermo.waitForIdle()
        println("GIRO3 dopo la domanda: ${scritte()} toast ${ShadowToast.getTextOfLatestToast()}")
        barra.performClick()
        schermo.waitForIdle()
        println("GIRO3 toccata la barra dopo la domanda: ${scritte()}")
        assertTrue("detto da qualche parte", scritte().any { "farmacia" in it || "rispondere" in it } || ShadowToast.getTextOfLatestToast() != null)
    }

    @Test
    fun `rB tolta una frase a metà, si può rimettere`() {
        accendi()
        scrivi("scrivi alla signora Bruni che il furgone non parte e")
        esci(); rientra()
        inCasa("rientro")
        barra.performClick()
        aspetta("scrivi alla signora Bruni che il furgone non parte e")
        schermo.onNodeWithText("scrivi alla signora Bruni che il furgone non parte e").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli").performClick()
        schermo.waitForIdle()
        Thread.sleep(300)
        schermo.waitForIdle()
        println("GIRO3 dopo Togli: ${scritte()}")
        assertTrue(scritte().any { "Rimetti" in it })
    }

    private fun apriDalFilo() {
        accendi(colFilo = true, scritte = listOf(CosaNelFilo.Nota("Orario della farmacia: chiude alle venti")))
        attendi("il filo in tabella") { cercatore.cheSiChiama("Orario della farmacia: chiude alle venti") != null }
        scrivi("farmacia")
        aspetta("Orario della farmacia: chiude alle venti")
        schermo.onNodeWithText("Orario della farmacia: chiude alle venti").performClick()
        aspetta("Il filo di prova")
        schermo.waitForIdle()
    }

    @Test
    fun `rC aperto il filo dalla ricerca, il tasto casa porta alla casa`() {
        apriDalFilo()
        // Ciò che fa AttivitaPrincipale.onNewIntent.
        schermo.runOnUiThread { servizi.mettiDaParte(); servizi.navigazione.allaBase() }
        Thread.sleep(500)
        inCasa("tasto casa")
    }

    @Test
    fun `rC aperto il filo dalla ricerca, a schermo spento si torna alla casa`() {
        apriDalFilo()
        esci()
        schermo.runOnUiThread { Casa.stato(servizi).schermoSpento() }
        Thread.sleep(500)
        shadowOf(Looper.getMainLooper()).idle()
        rientra()
        inCasa("schermo riacceso")
    }

    @Test
    fun `aperto il filo dalla ricerca, indietro ridà le lettere`() {
        apriDalFilo()
        indietro()
        attendi("le lettere") { servizi.bozza.contenuto.value.testo == "farmacia" }
        aspetta("Orario della farmacia: chiude alle venti")
    }

    @Test
    fun `col filo aperto si cerca dalla barra, e indietro richiude una cosa alla volta`() {
        accendi(colFilo = true)
        schermo.onRoot().performTouchInput { down(Offset(200f, 300f)); repeat(20) { moveBy(Offset(0f, 20f), 16) }; up() }
        aspetta("Il filo di prova")
        scrivi("buss")
        aspetta("Bussola")
        indietro()
        aspetta("Il filo di prova")
        indietro()
        inCasa("chiuso il filo")
    }

    private val androidx.compose.ui.test.junit4.AndroidComposeTestRule<*, *>.radice get() = onRoot()
    private fun androidx.compose.ui.test.junit4.AndroidComposeTestRule<*, *>.onRoot() = onNode(SemanticsMatcher("radice") { it.isRoot })
}
