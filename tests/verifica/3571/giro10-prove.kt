package red.filo.app.aree.chiedi

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowSystemClock
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.finti.ArgomentiFinti

@RunWith(AndroidJUnit4::class)
class Giro10Test {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    /** Va bene che apra, e va bene che non valga ancora: ma allora il comando resta lì da toccare. */
    @Test
    fun `r1 un tocco svelto su «Apri» non si perde`() {
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(Bozza(), ArgomentiFinti()) {
                    MessaggioDelFilo(CosaNelFilo.Risposta("[la pagina](https://esempio.it/)", finita = true, haLetto = true), Modifier.padding(top = 300.dp))
                }
            }
        }
        schermo.onNodeWithText("la pagina", useUnmergedTree = true).performTouchInput { click(Offset(3f, 5f)) }
        schermo.waitForIdle()
        ShadowSystemClock.advanceBy(Duration.ofMillis(500))
        schermo.onNodeWithText("Apri esempio.it").performClick()
        schermo.waitForIdle()
        val aperto = shadowOf(schermo.activity).nextStartedActivity != null
        val restaDaToccare = schermo.onAllNodesWithText("Apri esempio.it").fetchSemanticsNodes().isNotEmpty()
        assertTrue("il riquadro si è chiuso e il sito non si è aperto", aperto || restaDaToccare)
    }
}
