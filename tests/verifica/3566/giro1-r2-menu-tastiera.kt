package red.filo.app.verifica

import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale

/** Uno schermo da 411 × 891 con la barra di stato e la tastiera aperta: il menu di un risultato a metà si legge tutto. */
@RunWith(AndroidJUnit4::class)
@Config(qualifiers = "w411dp-h891dp-mdpi")
class MenuETastiera {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    /** Ciò che un telefono dice a ogni vista che lo chiede. Robolectric non lo ricorda: si ridà a chi arriva dopo. */
    private fun tastieraAperta() {
        schermo.runOnUiThread {
            ViewCompat.dispatchApplyWindowInsets(
                schermo.activity.window.decorView,
                WindowInsetsCompat.Builder().setInsets(Type.statusBars(), Insets.of(0, 40, 0, 0)).setInsets(Type.navigationBars(), Insets.of(0, 0, 0, 24))
                    .setInsets(Type.ime(), Insets.of(0, 0, 0, 330)).setVisible(Type.ime(), true).build(),
            )
        }
        schermo.waitForIdle()
    }

    @Test
    fun `r2 il menu sta sopra la tastiera`() {
        tastieraAperta()
        schermo.onNodeWithText("Persona di prova").performTouchInput { longClick() }
        schermo.waitForIdle()
        tastieraAperta()
        val ultima = schermo.onNodeWithText("Chiedi a Filo").fetchSemanticsNode().boundsInRoot
        val libero = schermo.activity.window.decorView.height - 330
        assertTrue("l'ultima voce finisce a ${ultima.bottom}, la tastiera comincia a $libero", ultima.bottom <= libero)
    }
}
