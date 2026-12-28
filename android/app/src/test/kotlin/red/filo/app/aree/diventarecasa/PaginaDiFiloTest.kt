package red.filo.app.aree.diventarecasa

import android.app.Application
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.provider.Settings
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.comune.Area
import red.filo.app.comune.Componente
import red.filo.app.comune.Servizi
import red.filo.app.comune.senzaAvvio

private object AreaCheSiRompe : Area {
    override val nome = "si_rompe"
    override fun vociDiPagina(servizi: Servizi) = error("rotta")
}

class ConLaPagina : FiloApp() {
    override val elenco = listOf(AreaCheSiRompe, Casa.senzaAvvio(), DiventareCasa)
}

/** La pagina di Filo e il suo interruttore, coi permessi e il ruolo di Android. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConLaPagina::class, qualifiers = "w411dp-h891dp-mdpi")
class PaginaDiFiloTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app get() = schermo.activity.application as FiloApp
    private val ruoli get() = shadowOf(app.getSystemService(RoleManager::class.java))

    private fun installaCasa(nome: String) {
        val cosa = ComponentName("prova.$nome", "prova.$nome.Prima")
        shadowOf((app as Application).packageManager).run {
            addOrUpdateActivity(android.content.pm.ActivityInfo().apply { packageName = cosa.packageName; name = cosa.className; nonLocalizedLabel = nome })
            addIntentFilterForActivity(cosa, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_HOME); addCategory(Intent.CATEGORY_DEFAULT) })
        }
    }

    private fun apriLaPagina() {
        schermo.onRoot().performTouchInput { longClick() }
        schermo.onNodeWithText(CASA).assertIsDisplayed()
    }

    private fun esceETorna() {
        schermo.activityRule.scenario.moveToState(Lifecycle.State.STARTED)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
    }

    private fun siLegge(testo: String) = schermo.waitUntil(5_000) { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty() }

    @Test
    fun `l'interruttore chiede il ruolo, dice il vero se lo si perde da fuori, e ogni voce si spiega`() {
        installaCasa("Nova")
        ruoli.addAvailableRole(RoleManager.ROLE_HOME)
        apriLaPagina()
        siLegge("ora è Nova")
        schermo.onNodeWithText(CASA).performClick()
        schermo.waitUntil(5_000) { shadowOf(schermo.activity).peekNextStartedActivityForResult() != null }
        val domanda = shadowOf(schermo.activity).nextStartedActivityForResult
        ruoli.addHeldRole(RoleManager.ROLE_HOME)
        schermo.runOnUiThread { shadowOf(schermo.activity).receiveResult(domanda.intent, 0, null) }
        siLegge("Acceso")
        assertTrue(app.servizi.componenti.acceso(Componente.CASA))

        ruoli.removeHeldRole(RoleManager.ROLE_HOME)
        esceETorna()
        siLegge("Spento, ora è Nova")
        for (voce in app.servizi.aree.vociDiPagina) {
            schermo.onNodeWithText(voce.testo).performTouchInput { longClick() }
            schermo.onNodeWithText(voce.spiegazione).assertIsDisplayed()
            schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
            schermo.waitForIdle()
        }
    }

    @Test
    fun `spegnere con una casa sola la restituisce, con più case dice quale toccare e apre la scelta`() {
        installaCasa("Nova")
        CaseDelTelefono(app).ricorda()
        ruoli.addHeldRole(RoleManager.ROLE_HOME)
        app.servizi.componenti.accendi(Componente.CASA)
        CaseDelTelefono(app).restituisci()
        assertFalse("tolta quella di Filo, Android torna da sé all'altra", app.servizi.componenti.acceso(Componente.CASA))

        app.servizi.componenti.accendi(Componente.CASA)
        installaCasa("Altra")
        apriLaPagina()
        esceETorna()
        schermo.onNodeWithText(CASA).performClick()
        schermo.onNodeWithText("Android ti fa scegliere la casa: tocca Nova").assertIsDisplayed()
        schermo.onNodeWithText("Apri").performClick()
        schermo.waitUntil(5_000) { shadowOf(app as Application).peekNextStartedActivity() != null }
        assertEquals(Settings.ACTION_HOME_SETTINGS, shadowOf(app as Application).nextStartedActivity.action)
        assertTrue(app.servizi.componenti.acceso(Componente.CASA))
    }

    @Test
    fun `lo schermo che si spegne riporta alla casa solo se davanti c'è Filo`() {
        apriLaPagina()
        schermo.activityRule.scenario.moveToState(Lifecycle.State.STARTED)
        app.sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
        schermo.waitForIdle()
        assertEquals("davanti c'era un'altra app", 2, app.servizi.navigazione.pila.value.size)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        app.sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
        schermo.waitForIdle()
        assertEquals(1, app.servizi.navigazione.pila.value.size)
    }

    private companion object {
        const val CASA = "Filo è la casa"
    }
}
