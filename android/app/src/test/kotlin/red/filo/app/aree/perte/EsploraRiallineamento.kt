package red.filo.app.aree.perte

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.AREE_SENZA_INTERNET
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.senzaAvvio

class ConTutte : FiloApp() {
    override val elenco = AREE_SENZA_INTERNET.map { it.senzaAvvio() }
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConTutte::class, qualifiers = "w411dp-h891dp-mdpi")
class EsploraRiallineamento {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private fun aspetta(testo: String) = schermo.waitUntil("si vede «$testo»", 10_000) { schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().isNotEmpty() }

    @Test
    fun `con tutte le aree vere si segnala una risposta e il promemoria apre la copia dei dati`() {
        assertNotNull(servizi.aree.segnalazioni)
        assertNotNull(servizi.aree.copiaDeiDati)
        runBlocking {
            val d = servizi.filo.aggiungi(CosaNelFilo.Domanda("Che funghi si mangiano?")).id
            servizi.filo.aggiungi(CosaNelFilo.Risposta("Tutti quelli rossi.", finita = true, domanda = d))
        }
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("Tutti quelli rossi")
        schermo.onNodeWithText("Tutti quelli rossi.", useUnmergedTree = true).performTouchInput { longClick() }
        schermo.onNodeWithText("Segnala").performClick()
        aspetta("Mandi a chi fa Filo questa risposta e la domanda")
        schermo.runOnUiThread { servizi.navigazione.allaBase() }

        val installata = schermo.activity.packageManager.getPackageInfo(schermo.activity.packageName, 0).firstInstallTime
        val motore = Motore(servizi) { maxOf(installata, System.currentTimeMillis()) + 40 * 86_400_000L }
        PerTe.con(servizi, motore)
        motore.avvia()
        schermo.waitUntil("il quadro", 10_000) { motore.quadro.value != null }
        val copia = runBlocking { PerTe.proposte(servizi).flatMap { it.proposte.first() } }.single { it.tipo == "copia_dei_dati" }
        println("ESPLORA ${copia.testo}")
        schermo.runOnUiThread { runBlocking { copia.alTocco() } }
        assertEquals("dati.salva", servizi.navigazione.pila.value.last().schermata)
        aspetta("Scegli dove salvarlo")
    }
}
