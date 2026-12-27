package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

@RunWith(AndroidJUnit4::class)
class AnnullaPremuto {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r3 il menu aperto da Annulla non annulla quando si alza il dito`() {
        var annullate = 0
        val menu = Menu("Luce accesa in cucina", voci = listOf(VoceDiMenu("Copia") {}))
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(Bozza()) {
                    MessaggioDelFilo(CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina")), Modifier.padding(top = 300.dp), menu = menu, alAnnulla = { annullate++ })
                }
            }
        }
        schermo.onNodeWithText("Annulla").performTouchInput { down(center); advanceEventTime(1200); up() }
        schermo.waitForIdle()
        assertEquals(0, annullate)
    }
}
