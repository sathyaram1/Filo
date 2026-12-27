package red.filo.app.aree.casa

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

/** Si copia in `android/app/src/test/kotlin/red/filo/app/aree/casa/Giro1CasaTest.kt`, poi `npm run android:test -- --tests '*Giro1*'`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro1CasaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val comuni = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
    private val telefono = AppFinte(comuni, comuni.map { it.pacchetto })
    private val colFilo = object : Area {
        override val nome = "finta"
        override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
    }
    private val passo = "Fai vedere a Filo quali app usi"
    private lateinit var servizi: ServiziFinti

    @Before
    fun apri() {
        servizi = ServiziFinti(schermo.activity, listOf(Casa, colFilo), app = telefono)
        servizi.aree.avvia()
        val casa = Casa.schermate(servizi).single()
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
        comuni.forEach { aspetta(it.nome) }
        schermo.mainClock.advanceTimeBy(1_000)
    }

    private fun aspetta(testo: String) = schermo.waitUntil(testo, 5_000) { schermo.onNodeWithText(testo).isDisplayed() }
    private val spiegazione get() = schermo.onNode(hasText("Così in casa", substring = true))

    /** Le quattro app restano disegnate, e vive, sotto il filo e sotto l'elenco: come si vede lo dicono le immagini di giro1-r1-r4-immagini.kt. */
    @Test
    fun `r1 col filo aperto un tocco dove stava un'app non la apre`() {
        val dovEra = schermo.onNodeWithText("Telefono").fetchSemanticsNode().boundsInRoot.center
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("Il filo di prova")
        schermo.waitForIdle()
        schermo.onRoot().performTouchInput { down(dovEra); up() }
        schermo.waitForIdle()
        assertEquals(emptyList<String>(), telefono.chieste)
    }

    /** I permessi finti dicono che Filo non è la casa: «indietro» deve arrivare ad Android. */
    @Test
    fun `r2 finché Filo non è la casa del telefono, indietro ne esce`() {
        schermo.runOnUiThread { assertFalse("in casa «indietro» lo ferma Filo", schermo.activity.onBackPressedDispatcher.hasEnabledCallbacks()) }
    }

    @Test
    fun `r5 spinta via la spiegazione, la proposta è rifiutata e non torna subito`() {
        aspetta(passo)
        schermo.onNodeWithText(passo).performClick()
        schermo.waitUntil(5_000) { spiegazione.isDisplayed() }
        spiegazione.performTouchInput { swipeRight() }
        schermo.waitUntil(5_000) { !spiegazione.isDisplayed() }
        schermo.mainClock.advanceTimeBy(2_000)
        Thread.sleep(500)
        schermo.waitForIdle()
        assertFalse(schermo.onNodeWithText(passo).isDisplayed())
    }
}
