package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.RigaDiTesto

@RunWith(AndroidJUnit4::class)
class ValoreLungo {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private fun largo(valore: String): Int {
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(Bozza()) { RigaDiTesto("Notifiche", valore = valore) {} } } }
        schermo.waitForIdle()
        return schermo.onNodeWithText("Notifiche", useUnmergedTree = true).fetchSemanticsNode().size.width
    }

    @Test
    fun `r7 un valore lungo non cancella il nome della voce`() {
        val col = largo("Accese, solo contate, da lunedì 22 dicembre")
        assertTrue("il nome ha $col pixel", col >= 60)
    }
}
