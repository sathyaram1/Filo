package red.filo.app.aree.chiedi

import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Navigazione

class ConLeDomande : FiloApp() {
    override val elenco = listOf(Chiedi)
}

/** Toccare una cifra o un modello nella pagina di Filo lo cambia davvero: se il tocco si rompesse varrebbe ancora il tetto di prima. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConLeDomande::class, qualifiers = "w411dp-h891dp-mdpi")
class PagineTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi get() = (schermo.activity.application as FiloApp).servizi

    private fun scegli(pagina: String, voce: String) {
        schermo.runOnUiThread { servizi.navigazione.apri(pagina) }
        schermo.waitUntil(5_000) { schermo.onAllNodesWithText(voce).fetchSemanticsNodes().isNotEmpty() }
        schermo.onNodeWithText(voce).performClick()
        schermo.waitForIdle()
        assertEquals("scelto, si torna dov'era", Navigazione.BASE, servizi.navigazione.pila.value.last())
    }

    @Test
    fun `il tetto e il modello toccati sono quelli che valgono`() {
        scegli(TETTO_DI_SPESA, "10\u00A0$ al mese")
        assertEquals(10, servizi.impostazioni.leggi(TETTO))
        scegli(MODELLO_DI_FILO, ModelloClaude.HAIKU.nome)
        assertEquals(ModelloClaude.HAIKU, servizi.impostazioni.leggi(MODELLO))
    }
}
