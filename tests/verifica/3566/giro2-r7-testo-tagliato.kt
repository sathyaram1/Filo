package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Menu

@RunWith(AndroidJUnit4::class)
class TestoTagliato {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r7 un testo tagliato si legge intero anche se il menu ha già una spiegazione`() {
        val lungo = List(10) { "riga $it" }.joinToString("\n")
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(Bozza()) { Column(Modifier.padding(top = 100.dp)) { RigaDiTesto("Persona", sotto = lungo, menu = Menu("Persona", "L'hai cercata ieri")) {} } }
            }
        }
        schermo.onNodeWithText("Persona").performTouchInput { longClick() }
        val nelMenu = hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle))
        schermo.onNode(nelMenu and hasText("riga 9", substring = true), useUnmergedTree = true).assertExists()
    }
}
