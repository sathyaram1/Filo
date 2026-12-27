package red.filo.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.Bozza
import red.filo.app.comune.Componente
import red.filo.app.comune.Navigazione
import red.filo.app.comune.bozzaRicordata
import red.filo.app.comune.componente
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** L'app com'è, con le aree vere: qui si prova solo ciò che resta vero qualunque area si riempia. */
@RunWith(AndroidJUnit4::class)
class AttivitaPrincipaleTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi get() = (schermo.activity.application as FiloApp).servizi

    @Test
    fun `l'app si apre sulla casa, e qualcosa si vede`() {
        assertEquals(listOf(Navigazione.CASA), servizi.navigazione.pila.value.map { it.schermata })
        schermo.onRoot().onChildren().onFirst().assertIsDisplayed()
    }

    @Test
    fun `l'elenco di tutte le app aperto per nome resta aperto, e indietro torna alla casa`() {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
        schermo.waitForIdle()
        assertEquals(Navigazione.TUTTE_LE_APP, servizi.navigazione.pila.value.last().schermata)
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
        assertEquals(listOf(Navigazione.CASA), servizi.navigazione.pila.value.map { it.schermata })
    }

    @Test
    fun `uscire da Filo mette da parte la frase a metà, e dopo un riavvio c'è ancora`() {
        fun riaperta() = bozzaRicordata(schermo.activity, CoroutineScope(Dispatchers.Default))
        servizi.bozza.allega(Allegato.Link("https://esempio.it"))
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("ricordami di chiamare la")
        schermo.waitForIdle()
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        schermo.waitUntil(5_000) { riaperta().lasciate.value.isNotEmpty() }
        assertTrue("la barra è vuota", riaperta().contenuto.value.vuoto)
        assertEquals(Bozza.Contenuto("ricordami di chiamare la", listOf(Allegato.Link("https://esempio.it"))), riaperta().lasciate.value.single().contenuto)
    }

    @Test
    fun `all'avvio non si chiede niente, e ciò che vuole un permesso resta spento`() {
        schermo.waitForIdle()
        val attivita = schermo.activity
        assertNull(shadowOf(attivita).lastRequestedPermission)
        assertNull(shadowOf(attivita).nextStartedActivityForResult)
        assertNull(shadowOf(attivita.application).nextStartedActivity)
        assertEquals(emptyList<Permesso>(), Permesso.entries.filter { servizi.permessi.stato(it) == StatoPermesso.NEGATO })
        assertEquals(emptyList<Componente>(), Permesso.entries.mapNotNull { it.componente }.filter(servizi.componenti::acceso))
    }
}
