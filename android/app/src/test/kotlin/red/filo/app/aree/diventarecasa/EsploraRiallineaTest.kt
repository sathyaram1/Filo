package red.filo.app.aree.diventarecasa

import android.os.Looper
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.aree.ricerca.TelefonoDiProva
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.finti.CasaFinta

class ConLaRicerca : FiloApp() {
    override val elenco = listOf(CasaFinta, DiventareCasa, Ricerca)

    override fun onCreate() {
        TelefonoDiProva(this).run {
            installa("Mappe finte", "finta.mappe")
            installa("Preferiti finti", "finta.preferiti")
        }
        super.onCreate()
    }
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConLaRicerca::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class EsploraRiallineaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val app get() = schermo.activity.application as FiloApp
    private val servizi get() = app.servizi
    private val cercatore get() = servizi.aree.risultati as Cercatore
    private val barra get() = schermo.onNodeWithContentDescription(SCRIVI_A_FILO)

    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun scrivi(testo: String) {
        aspetta("la barra") { schermo.waitForIdle(); schermo.onAllNodesWithContentDescription(SCRIVI_A_FILO).fetchSemanticsNodes().isNotEmpty() }
        barra.performTextReplacement(testo)
        aspetta("i risultati di «$testo»") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
    }
    private fun ceSchermo(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty()
    private val inCima get() = servizi.navigazione.pila.value.last().schermata

    @Test
    fun `scrivendo impostazioni di Filo si apre la pagina, e le app si trovano ancora`() {
        aspetta("le app") { cercatore.cheSiChiama("Mappe finte") != null }
        aspetta("la pagina") { cercatore.cheSiChiama("Impostazioni di Filo") != null }
        for (parole in listOf("impostazioni di Filo", "impostazioni filo", "impostaz", "pagina di filo", "torna alla casa di prima", "preferenze")) {
            scrivi(parole)
            println("ESPLORA «$parole»: riga ${ceSchermo("Impostazioni di Filo")}, tutte ${cercatore.righe.value}")
        }
        scrivi("mappe")
        schermo.onNodeWithText("Mappe finte").assertIsDisplayed()

        scrivi("impostazioni di Filo")
        schermo.onNodeWithText("Impostazioni di Filo").performClick()
        aspetta("la pagina di Filo") { inCima == Navigazione.PAGINA_DI_FILO }
        schermo.onNodeWithText("Filo è la casa").assertIsDisplayed()
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        aspetta("la casa") { inCima == Navigazione.CASA }

        scrivi("impostazioni di Filo")
        barra.performImeAction()
        aspetta("la pagina con Invio") { inCima == Navigazione.PAGINA_DI_FILO }
        schermo.onNodeWithText("Filo è la casa").assertIsDisplayed()
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }

        scrivi("app")
        scrivi("")
        schermo.onNodeWithText("Tutte le app").performClick()
        aspetta("tutte le app") { inCima == Navigazione.TUTTE_LE_APP }
        assertEquals(2, servizi.navigazione.pila.value.size)
    }
}
