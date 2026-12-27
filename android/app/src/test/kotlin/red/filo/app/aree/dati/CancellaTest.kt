package red.filo.app.aree.dati

import androidx.activity.compose.setContent
import androidx.compose.runtime.remember
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo

@RunWith(AndroidJUnit4::class)
class CancellaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `un doppio tocco non cancella, il secondo tocco voluto sì, e chi ci ripensa torna com'era`() {
        var volte = 0
        schermo.mainClock.autoAdvance = false
        schermo.runOnUiThread {
            schermo.activity.setContent { AmbienteFilo(remember { Bozza() }) { PaginaCancella(null, null, {}, { volte++ }) } }
        }
        fun passano(millesimi: Long) { schermo.mainClock.advanceTimeBy(millesimi); schermo.waitForIdle() }
        passano(100)
        schermo.onNodeWithText("Cancella tutto").performClick()
        passano(100)
        schermo.onNodeWithText("Tocca ancora per cancellare").performClick()
        passano(100)
        assertEquals("un doppio tocco", 0, volte)

        passano(6_000)
        schermo.onNodeWithText("Cancella tutto").performClick()
        passano(UN_ATTIMO + 100)
        assertEquals("il tempo è passato: si riparte dal primo tocco", 0, volte)
        schermo.onNodeWithText("Tocca ancora per cancellare").performClick()
        passano(100)
        assertEquals(1, volte)
    }
}
