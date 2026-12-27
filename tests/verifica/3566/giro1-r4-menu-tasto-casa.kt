package red.filo.app.verifica

import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale

@RunWith(AndroidJUnit4::class)
class MenuETastoCasa {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r4 il tasto casa chiude il menu`() {
        schermo.onNodeWithText("Persona di prova").performTouchInput { longClick() }
        schermo.onNodeWithText("Chiama").assertIsDisplayed()
        val casa = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        schermo.runOnUiThread { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, casa) }
        schermo.waitForIdle()
        schermo.onNodeWithText("Chiama").assertDoesNotExist()
    }
}
