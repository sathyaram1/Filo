package red.filo.app

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.printToString
import androidx.compose.ui.test.swipeDown
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.servizi

@RunWith(AndroidJUnit4::class)
@Config(application = FiloApp::class, qualifiers = "w411dp-h891dp-mdpi")
class ProvaUsaEGetta {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun scende() {
        val servizi = schermo.activity.servizi
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Nota("Una nota di prova")) }
        schermo.onRoot().performTouchInput { swipeDown(startY = height * 0.3f, endY = height * 0.8f) }
        runCatching { schermo.waitUntil("nota", 10_000) { schermo.onAllNodes(hasText("Una nota di prova")).fetchSemanticsNodes().isNotEmpty() } }
            .onFailure { throw AssertionError("DIAGNOSI ${servizi.navigazione.pila.value} ${servizi.bozza.contenuto.value} ${schermo.onRoot().printToString()}") }
    }
}
