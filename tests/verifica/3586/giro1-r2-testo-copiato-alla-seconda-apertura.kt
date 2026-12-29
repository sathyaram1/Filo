package red.filo.app.aree.sopraleapp

import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import red.filo.app.FiloApp
import red.filo.app.comune.ferma

/** Per lanciarla va in `android/app/src/test/kotlin/red/filo/app/aree/sopraleapp/`: usa l'app finta delle prove dell'area. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConLaBarraSopra::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaCopiatoTest {
    @get:Rule
    val schermo = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @After
    fun ferma() = (app as FiloApp).ferma()

    private fun apri(prova: () -> Unit) {
        val finestra = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).setup().topActivityResumed(true).windowFocusChanged(true)
        try { schermo.waitForIdle(); prova() } finally { finestra.pause().stop().destroy() }
    }

    @Test
    fun `r2 chi scrive e cancella in una sola apertura ritrova il testo copiato alla seconda`() {
        val appunti = app.getSystemService(ClipboardManager::class.java)
        appunti.setPrimaryClip(ClipData.newPlainText("", "36 pezzi a 7,40"))
        ReflectionHelpers.callInstanceMethod<Unit>(appunti.primaryClipDescription!!, "setTimestamp", ReflectionHelpers.ClassParameter.from(Long::class.javaPrimitiveType, System.currentTimeMillis()))
        val campo = schermo.onNode(hasSetTextAction())
        apri {
            schermo.onNodeWithText("Incolla e chiedi").assertIsDisplayed()
            campo.performTextInput("quanto")
            schermo.waitForIdle()
            campo.performTextClearance()
            schermo.waitForIdle()
        }
        apri { schermo.onNodeWithText("Incolla e chiedi").assertIsDisplayed() }
    }
}
