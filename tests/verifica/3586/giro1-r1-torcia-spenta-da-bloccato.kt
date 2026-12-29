package red.filo.app.aree.sopraleapp

import android.app.Application
import android.app.KeyguardManager
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowCameraCharacteristics
import red.filo.app.FiloApp
import red.filo.app.comune.ferma

/** Per lanciarla va in `android/app/src/test/kotlin/red/filo/app/aree/sopraleapp/`: usa l'app finta delle prove dell'area. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConLaBarraSopra::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaTorciaSpentaTest {
    @get:Rule
    val schermo = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @After
    fun ferma() = (app as FiloApp).ferma()

    private fun siLegge(testo: String) = schermo.waitUntil(5_000) { schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty() }

    @Test
    fun `r1 spenta la torcia da bloccato, lo schermo non dice più che è accesa`() {
        shadowOf(app.getSystemService(KeyguardManager::class.java)).setKeyguardLocked(true)
        val luci = shadowOf(app.getSystemService(CameraManager::class.java))
        luci.addCamera("0", ShadowCameraCharacteristics.newCameraCharacteristics().also { shadowOf(it).set(CameraCharacteristics.FLASH_INFO_AVAILABLE, true) })
        val finestra = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).setup().topActivityResumed(true).windowFocusChanged(true)
        try {
            schermo.onNode(hasSetTextAction()).performTextInput("accendi la torcia")
            schermo.onNodeWithContentDescription("Invia").performClick()
            siLegge("Spegni")
            assertEquals(true, luci.getTorchMode("0"))
            schermo.onNodeWithText("Spegni").performClick()
            siLegge("Annullata")
            assertEquals(false, luci.getTorchMode("0"))
            schermo.onNodeWithText("Torcia accesa").assertDoesNotExist()
        } finally {
            finestra.pause().stop().destroy()
        }
    }
}
