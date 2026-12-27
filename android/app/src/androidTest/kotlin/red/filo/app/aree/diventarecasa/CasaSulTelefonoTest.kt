package red.filo.app.aree.diventarecasa

import android.accessibilityservice.AccessibilityService
import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Componente
import red.filo.app.comune.Navigazione
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Il ruolo di casa con l'Android vero: la sua domanda, il suo tasto, e la casa che c'era. Il riavvio lo prova `android-riavvio.mjs`. */
@RunWith(AndroidJUnit4::class)
class CasaSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val dito = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val servizi by lazy { (InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as FiloApp).servizi }
    private val case by lazy { CaseDelTelefono(servizi.contesto) }

    private fun aspetta(cosa: String, vale: () -> Boolean) {
        val fine = SystemClock.elapsedRealtime() + 15_000
        while (!vale()) {
            assertTrue("$cosa: davanti c'è ${dito.rootInActiveWindow?.packageName}", SystemClock.elapsedRealtime() < fine)
            SystemClock.sleep(100)
        }
    }

    private fun AccessibilityNodeInfo.tocca(): Boolean = generateSequence(this) { it.parent }.firstOrNull { it.isClickable }?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true

    private fun toccaLInterruttore() {
        val voce = servizi.aree.vociDiPagina.single { it.posto == VoceDiPagina.Posto.CASA }
        servizi.ambito.launch { voce.alTocco() }
    }

    private fun ruolo() = servizi.permessi.stato(Permesso.CASA)

    @Test
    fun diventaCasaIlTastoPortaAllaBaseESiTornaAQuellaDiPrima() {
        val diPrima = case.attuale()!!
        assertNotEquals(servizi.contesto.packageName, diPrima.pacchetto)

        toccaLInterruttore()
        aspetta("la domanda di Android") { dito.rootInActiveWindow?.findAccessibilityNodeInfosByViewId("android:id/button1")?.isNotEmpty() == true }
        takeScreenshot().writeToTestStorage("domanda-della-casa")
        aspetta("Filo nell'elenco") { dito.rootInActiveWindow?.findAccessibilityNodeInfosByText("Filo")?.any { it.text?.toString() == "Filo" && it.tocca() } == true }
        aspetta("il sì") { dito.rootInActiveWindow?.findAccessibilityNodeInfosByViewId("android:id/button1")?.any { it.isEnabled && it.tocca() } == true }
        aspetta("Filo è la casa") { ruolo() == StatoPermesso.DATO }

        aspetta("Filo di nuovo davanti") { dito.rootInActiveWindow?.packageName == servizi.contesto.packageName }
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.PAGINA_DI_FILO) }
        dito.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
        aspetta("il tasto casa porta alla base") { servizi.navigazione.pila.value.size == 1 }
        assertEquals(servizi.contesto.packageName, dito.rootInActiveWindow.packageName)

        toccaLInterruttore()
        aspetta("la casa di prima") { ruolo() != StatoPermesso.DATO && case.attuale() == diPrima }
        dito.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
        aspetta("davanti c'è la casa di prima") { dito.rootInActiveWindow?.packageName == diPrima.pacchetto }
    }

    @After
    fun fotografa() {
        // Non quello di AndroidX: aspetta che la finestra di Filo si ridisegni, e qui davanti c'è l'altra casa.
        dito.takeScreenshot()?.writeToTestStorage("casa")
        servizi.componenti.spegni(Componente.CASA)
    }
}
