package red.filo.app

import android.content.Intent
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Componente
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.SenzaInternet
import red.filo.app.comune.Servizi
import red.filo.app.comune.componente
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.ferma
import red.filo.app.finti.ServiziFinti

/** L'app com'è, con le aree vere: qui si prova solo ciò che resta vero qualunque area si riempia. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaInternet::class)
class AttivitaPrincipaleTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app get() = schermo.activity.application as FiloApp
    private val servizi get() = app.servizi

    @After
    fun chiudi() = app.ferma()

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
    fun `da qualunque parte si vada via la frase a metà si ritrova toccando la barra, coi suoi allegati`() {
        val barra = schermo.onNode(hasSetTextAction())
        val frase = Bozza.Contenuto("ricordami di chiamare la", listOf(Allegato.Link("https://esempio.it")))
        val vie = mapOf<String, () -> Unit>(
            "un'altra app" to { schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED).moveToState(Lifecycle.State.RESUMED) },
            "il tasto casa" to {
                val casa = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                schermo.runOnUiThread { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, casa) }
            },
            "tutte le app" to {
                schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
                schermo.waitForIdle()
                schermo.runOnUiThread { servizi.navigazione.indietro() }
            },
            "indietro" to { schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() } },
        )
        servizi.bozza.allega(frase.allegati.single())
        barra.performClick()
        barra.performTextInput(frase.testo)
        for ((via, vai) in vie) {
            schermo.waitForIdle()
            assertEquals("prima di: $via", frase, servizi.bozza.contenuto.value)
            vai()
            schermo.waitForIdle()
            assertTrue("$via: la barra è vuota", servizi.bozza.contenuto.value.vuoto)
            barra.performClick()
            schermo.waitUntil("$via: la frase si ritrova", 10_000) { schermo.onNodeWithText(frase.testo).isDisplayed() }
            schermo.onNodeWithText(frase.testo).performClick()
        }
    }

    @Test
    fun `mandata una domanda si apre il filo e la barra lascia la tastiera, dalla casa e da dentro il filo`() {
        val mandate = mutableListOf<String>()
        val risponde = object : Area {
            override val nome = "finta"
            override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
            override fun domande(servizi: Servizi) = object : Domande { override suspend fun manda(contenuto: Bozza.Contenuto, quando: Long?): Long? = null.also { mandate += contenuto.testo } }
        }
        val finti = ServiziFinti(schermo.activity.application, listOf(Casa, Ricerca, risponde))
        finti.aree.avvia()
        val casa = finti.aree.schermate.single { it.nome == Navigazione.CASA }
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(finti.bozza, sfondo = null) { casa.contenuto(null) } } }
        val barra = schermo.onNode(hasSetTextAction())
        for ((domanda, manda) in listOf<Pair<String, () -> Unit>>(
            "a che ora chiude?" to { barra.performImeAction() },
            "e domani a pranzo?" to { schermo.onNodeWithText("Chiedi a Filo").performClick() },
        )) {
            barra.performClick()
            barra.performTextInput(domanda)
            schermo.waitUntil(5_000) { schermo.onNodeWithText("Chiedi a Filo").isDisplayed() }
            manda()
            schermo.waitUntil("mandata: $domanda", 10_000) { mandate.lastOrNull() == domanda }
            schermo.waitUntil("si vede il filo", 5_000) { schermo.onNodeWithText("Il filo di prova").isDisplayed() }
            barra.assertIsNotFocused()
            assertEquals(Navigazione.FILO, finti.navigazione.pila.value.last().schermata)
        }
        finti.ambito.cancel()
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
