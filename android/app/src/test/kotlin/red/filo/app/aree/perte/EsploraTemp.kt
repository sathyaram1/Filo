package red.filo.app.aree.perte

import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.senzaAvvio

class AppEsplora : FiloApp() {
    override val elenco = red.filo.app.comune.AREE_SENZA_INTERNET.map { if (it === red.filo.app.aree.ricerca.Ricerca) it else it.senzaAvvio() }
}

@RunWith(AndroidJUnit4::class)
@Config(application = AppEsplora::class, qualifiers = "w411dp-h891dp-mdpi")
class EsploraTemp {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private fun quanti(t: String) = schermo.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().size

    @Test
    fun `scrivendo i risultati coprono l'elenco, e indietro lo ridà`() {
        val servizi = (schermo.activity.application as FiloApp).servizi
        schermo.waitForIdle()
        schermo.runOnUiThread { servizi.navigazione.apri(PerTe.ELENCO) }
        schermo.waitUntil(10_000) { quanti("Non ti aspetta nessuno") == 1 }
        val barra = schermo.onNode(hasSetTextAction() and hasContentDescription(SCRIVI_A_FILO))
        barra.performClick()
        schermo.waitForIdle()
        assertEquals("solo toccata, l'elenco si legge ancora", 1, quanti("Non ti aspetta nessuno"))
        barra.performTextReplacement("ciao")
        schermo.waitUntil(10_000) { quanti("Chiedi a Filo") >= 1 }
        assertEquals(0, quanti("Non ti aspetta nessuno"))
        println("ALBERO " + schermo.onNodeWithText("Chiedi a Filo", substring = true).fetchSemanticsNode().boundsInRoot + " " + barra.fetchSemanticsNode().boundsInRoot)
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitUntil(10_000) { quanti("Non ti aspetta nessuno") == 1 }
        assertEquals("", servizi.bozza.contenuto.value.testo)
        assertEquals(PerTe.ELENCO, servizi.navigazione.pila.value.last().schermata)
        barra.performTextReplacement("che ore sono")
        schermo.waitUntil(10_000) { quanti("Chiedi a Filo") >= 1 }
        schermo.onNodeWithText("Chiedi a Filo", substring = true).performClick()
        schermo.waitUntil(10_000) { servizi.navigazione.pila.value.last().schermata == Navigazione.FILO }
        assertEquals(listOf(Navigazione.CASA, PerTe.ELENCO, Navigazione.FILO), servizi.navigazione.pila.value.map { it.schermata })
    }
}
