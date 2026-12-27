package red.filo.app.aree.diventarecasa

import android.app.Application
import android.content.Intent
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.test.onRoot
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Navigazione
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.Permesso

class SenzaUso : FiloApp() {
    override fun onCreate() {
        org.robolectric.Shadows.shadowOf(getSystemService(android.app.AppOpsManager::class.java))
            .setMode(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), packageName, android.app.AppOpsManager.MODE_IGNORED)
        super.onCreate()
    }
}

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaUso::class, qualifiers = "w411dp-h891dp-mdpi")
class EsploraInsiemeTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val app get() = schermo.activity.application as FiloApp
    private fun aspetta(t: String) = schermo.waitUntil(t, 8_000) { schermo.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun quante(t: String) = schermo.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().size
    private fun esceETorna() {
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
    }

    @Test
    fun `primo avvio con la casa vera`() {
        val uso = Permesso.USO_DELLE_APP.motivo
        val notifiche = Permesso.NOTIFICHE.motivo
        aspetta(uso)
        assertEquals(1, quante(uso))
        schermo.onNodeWithText(uso).performClick()
        aspetta("· Apri")
        val guida = "${Permesso.USO_DELLE_APP.guida} · Apri"
        schermo.onNodeWithText(guida).performTouchInput { swipeRight() }
        schermo.waitUntil("rifiuto", 5_000) { runBlocking { app.servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first().size == 1 } }
        schermo.waitForIdle()
        assertEquals("niente subito dopo un no", 0, quante(uso) + quante(notifiche) + quante("· Apri"))
        esceETorna()
        aspetta(notifiche)
        assertEquals(0, quante(uso))
        // «Non dirmelo più»
        schermo.onNodeWithText(notifiche).performTouchInput { longClick() }
        aspetta("Non dirmelo più")
        schermo.onNodeWithText("Non dirmelo più").performClick()
        esceETorna()
        aspetta(Permesso.CASA.motivo)
        // La pagina di Filo dalla casa vera, col passo rifiutato.
        schermo.onRoot().performTouchInput { longClick(center.copy(y = 200f)) }
        aspetta("Vede quali app usi"); aspetta("Legge le notifiche"); aspetta("Filo è la casa")
        println("VOCI " + app.servizi.aree.vociDiPagina.map { it.testo })
        (app as Application).sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
        schermo.waitForIdle()
        assertEquals(listOf(Navigazione.BASE), app.servizi.navigazione.pila.value)
        // Tutte le app aperto, schermo spento con Filo davanti e poi con un'altra davanti.
        app.servizi.navigazione.apri(Navigazione.TUTTE_LE_APP)
        schermo.waitForIdle()
        schermo.activityRule.scenario.moveToState(Lifecycle.State.STARTED)
        (app as Application).sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
        schermo.waitForIdle()
        assertEquals(2, app.servizi.navigazione.pila.value.size)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        schermo.runOnUiThread { schermo.activity.startActivity(Intent(schermo.activity, AttivitaPrincipale::class.java)) }
        (app as Application).sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
        schermo.waitForIdle()
        assertEquals(1, app.servizi.navigazione.pila.value.size)
    }
}
