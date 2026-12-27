package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

@RunWith(AndroidJUnit4::class)
@Config(qualifiers = "w411dp-h891dp-mdpi")
class MenuDellaBarra {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private fun tastiera(aperta: Boolean) {
        schermo.runOnUiThread {
            ViewCompat.dispatchApplyWindowInsets(
                schermo.activity.window.decorView,
                WindowInsetsCompat.Builder().setInsets(Type.ime(), Insets.of(0, 0, 0, if (aperta) 330 else 0)).setVisible(Type.ime(), aperta).build(),
            )
        }
        schermo.waitForIdle()
    }

    @Test
    fun `r6 inviata una frase e chiusa la tastiera, la barra vuota ha ancora il suo menu`() {
        val bozza = Bozza()
        val menu = Menu("Scrivi a Filo", voci = listOf(VoceDiMenu("Incolla e chiedi") {}))
        schermo.runOnUiThread {
            schermo.activity.setContent { AmbienteFilo(bozza) { Column(Modifier.fillMaxSize(), Arrangement.Bottom) { Barra(bozza, { bozza.prendi() }, menu = menu) } } }
        }
        tastiera(true)
        schermo.onNode(hasSetTextAction()).performTextInput("che ore sono")
        schermo.onNodeWithContentDescription("Invia").performClick()
        tastiera(false)
        schermo.onNode(hasSetTextAction()).performTouchInput { longClick() }
        schermo.onNodeWithText("Incolla e chiedi").assertIsDisplayed()
    }
}
