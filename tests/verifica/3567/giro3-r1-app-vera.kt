package red.filo.app

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Per girare si copia in android/app/src/test/kotlin/red/filo/app/. L'app com'è, con tutte le sue aree. */
@RunWith(AndroidJUnit4::class)
class Giro3AppVeraTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r1 nell'app vera, toccata la barra vuota si vede «Tutte le app»`() {
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.waitForIdle()
        Thread.sleep(1_000)
        schermo.waitForIdle()
        println("GIRO3 app vera: " + schermo.onAllNodes(SemanticsMatcher("testo") { it.config.getOrNull(SemanticsProperties.Text) != null }, useUnmergedTree = true)
            .fetchSemanticsNodes().flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty().map { t -> t.text } })
        schermo.waitUntil("«Tutte le app»", 5_000) { schermo.onNodeWithText("Tutte le app").isDisplayed() }
    }
}
