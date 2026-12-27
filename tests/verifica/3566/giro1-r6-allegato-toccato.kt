package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Allegato

@RunWith(AndroidJUnit4::class)
class AllegatoToccato {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r6 toccare un testo allegato e tagliato non lo toglie`() {
        val testo = "Domani la riunione è spostata alle dieci e mezza nella sala grande, porta i conti di marzo e quelli di aprile"
        val bozza = Bozza().apply { allega(Allegato.Testo(testo)) }
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(bozza) { Barra(bozza, {}, Modifier.padding(top = 200.dp)) } } }
        schermo.onNodeWithText(testo, useUnmergedTree = true).performTouchInput { click(Offset(40f, centerY)) }
        schermo.waitForIdle()
        assertEquals(listOf(Allegato.Testo(testo)), bozza.contenuto.value.allegati)
    }

    @Test
    fun `r7 un valore lungo non cancella il nome della voce`() {
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(Bozza()) { RigaDiTesto("Notifiche", valore = "Accese, solo contate, da lunedì 22 dicembre") {} } } }
        val largo = schermo.onNodeWithText("Notifiche", useUnmergedTree = true).fetchSemanticsNode().size.width
        org.junit.Assert.assertTrue("il nome ha $largo pixel", largo >= 72)
    }
}
