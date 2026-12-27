package red.filo.app.verifica

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo

/** Le notifiche del giorno sono dell'ascolto, il filo le mostra: chi mostra deve sapere quando il gruppo è toccato. */
@RunWith(AndroidJUnit4::class)
class GruppoToccato {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r1 il tocco su un gruppo arriva a chi lo mostra`() {
        val fatti = mutableListOf<String>()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(Bozza()) {
                    MessaggioDelFilo(CosaNelFilo.Gruppo("64 notifiche", 64, listOf("Posta"), "notifiche:oggi"), Modifier.padding(top = 100.dp)) { fatti += "elenco" }
                }
            }
        }
        schermo.onNodeWithText("64 notifiche").performClick()
        assertEquals(listOf("elenco"), fatti)
    }
}
