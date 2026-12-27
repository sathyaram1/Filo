package red.filo.app.aree.casa

import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

/** Per girare si copia in android/app/src/test/kotlin/red/filo/app/aree/casa/. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro2RimettiTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val comuni = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }

    @Before
    fun apri() {
        val servizi = ServiziFinti(schermo.activity, listOf(Casa), app = AppFinte(comuni, comuni.map { it.pacchetto }))
        servizi.aree.avvia()
        val casa = Casa.schermate(servizi).single()
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
        comuni.forEach { aspetta(it.nome) }
        schermo.mainClock.advanceTimeBy(1_000)
    }

    private fun aspetta(testo: String) = schermo.waitUntil(testo, 5_000) { schermo.onNodeWithText(testo).isDisplayed() }
    private fun centro(testo: String) = schermo.onNodeWithText(testo).fetchSemanticsNode().boundsInRoot.center

    /** Mentre si rimette, per un istante un posto può essere vuoto. */
    private val inOrdine get() = comuni.mapNotNull { app -> schermo.onAllNodesWithText(app.nome, useUnmergedTree = true).fetchSemanticsNodes().firstOrNull()?.let { app.nome to it.positionInRoot.x } }.sortedBy { it.second }.map { it.first }

    private fun trascina(da: String, a: Offset) {
        val strada = a - centro(da)
        schermo.onNodeWithText(da).performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
            repeat(20) { moveBy(strada / 20f, 16) }
            up()
        }
    }

    @Test
    fun `r1 spostata due volte di seguito, Rimetti disfa l'ultima e non la prima`() {
        val prima = inOrdine
        trascina(prima[0], centro(prima[2]))
        val dopoUna = listOf(prima[2], prima[1], prima[0], prima[3])
        schermo.waitUntil(5_000) { inOrdine == dopoUna }
        aspetta("${prima[0]} ora sta qui · Rimetti")
        trascina(prima[0], centro(prima[1]))
        val dopoDue = listOf(prima[2], prima[0], prima[1], prima[3])
        schermo.waitUntil(5_000) { inOrdine == dopoDue }
        schermo.waitForIdle()
        schermo.onNodeWithText("${prima[0]} ora sta qui · Rimetti").performClick()
        schermo.waitUntil(5_000) { inOrdine != dopoDue }
        Thread.sleep(500)
        schermo.waitForIdle()
        assertEquals(dopoUna, inOrdine)
    }
}
