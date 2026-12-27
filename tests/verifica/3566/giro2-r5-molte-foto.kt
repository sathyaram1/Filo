package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.contratti.Allegato

@RunWith(AndroidJUnit4::class)
@Config(qualifiers = "w411dp-h891dp-mdpi")
class MolteFoto {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private fun barraCon(foto: Int, tastiera: Int) {
        val bozza = Bozza().apply { repeat(foto) { allega(Allegato.Immagine("content://foto/$it", "image/jpeg")) } }
        schermo.runOnUiThread {
            schermo.activity.setContent { AmbienteFilo(bozza) { Column(Modifier.fillMaxSize().padding(bottom = tastiera.dp), Arrangement.Bottom) { Barra(bozza, {}) } } }
        }
    }

    @Test
    fun `r5 con venti foto condivise si scrive e si invia ancora`() {
        barraCon(20, tastiera = 0)
        schermo.onNodeWithContentDescription("Invia").assertIsDisplayed()
        schermo.onNode(hasSetTextAction()).assertIsDisplayed()
    }

    @Test
    fun `r5 con dodici foto e la tastiera aperta il campo si vede ancora`() {
        barraCon(12, tastiera = 330)
        val campo = schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInRoot
        assertTrue("$campo", campo.height > 20 && campo.bottom <= 891 - 330)
    }
}
