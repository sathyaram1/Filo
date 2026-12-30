package red.filo.app.aree.voce

import android.content.Intent
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.sopraleapp.AttivitaSopra
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.ferma

@RunWith(AndroidJUnit4::class)
@Config(application = AppDellaVoce::class, qualifiers = "w411dp-h891dp-mdpi")
class EsploraRiallineoTest {
    @get:Rule
    val schermo = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<AppDellaVoce>()
    private val servizi get() = app.servizi

    @After
    fun chiudi() {
        app.ferma()
        app.server.close()
    }

    private fun quanti(testo: String) = schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().size
    private fun nelFilo() = runBlocking { servizi.filo.flusso(500).first() }

    @Test
    fun `detta a voce e mandata da sopra un'altra app, porta tutti e due i segni`() {
        val finestra = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).create()
        finestra.start().postCreate(null).resume().visible().topActivityResumed(true).windowFocusChanged(true)
        schermo.waitForIdle()
        servizi.bozza.scrivi("Quale dei due conviene", aVoce = true)
        schermo.waitForIdle()
        schermo.onNodeWithContentDescription("Invia").performClick()
        schermo.waitUntil(10_000) { nelFilo().any { it.cosa is CosaNelFilo.Domanda } }
        val id = nelFilo().first { it.cosa is CosaNelFilo.Domanda }.id
        schermo.waitUntil(10_000) { runBlocking { servizi.archivio.frasi().delEvento(id) } != null }
        val dati = runBlocking { servizi.archivio.frasi().delEvento(id)!!.dati }
        println("ESPLORA dati $dati")
        assertTrue(dati, "\"sopraUnApp\":true" in dati && "\"aVoce\":true" in dati)
        finestra.pause().stop().destroy()
    }

    @Test
    fun `il menu di una frase da trascrivere non offre Copia, quello di una domanda si`() {
        shadowOf(app).grantPermissions(android.Manifest.permission.RECORD_AUDIO)
        servizi.impostazioni.scrivi(CHIAVE, ServerDellaVoce.BUONA.reversed())
        app.server.rete = false
        ActivityScenario.launch(AttivitaPrincipale::class.java).use {
            schermo.waitUntil(10_000) { schermo.onAllNodesWithText("Scrivi a Filo").fetchSemanticsNodes().isNotEmpty() }
            schermo.waitUntil(10_000) { servizi.allaBarra!!.stato.value == Ascolto.Riposo }
            schermo.waitForIdle()
            schermo.onNodeWithContentDescription("Parla a Filo").performClick()
            schermo.waitUntil(10_000) { app.orecchio.aperto }
            app.orecchio.parla(1.5)
            schermo.waitUntil(10_000) { (servizi.allaBarra!!.stato.value as? Ascolto.InAscolto)?.registra == true }
            app.orecchio.taci(2.5)
            schermo.waitUntil(10_000) { quanti("Frase a voce") > 0 && quanti("trascrivo appena") > 0 }
            schermo.onAllNodesWithText("Frase a voce", substring = true)[0].performTouchInput { longClick() }
            schermo.waitUntil(5_000) { quanti("Togli dal filo") > 0 }
            assertEquals(0, quanti("Copia"))
            assertEquals(0, quanti("Condividi"))
        }
    }

    @Test
    fun `il menu di una domanda offre Copia`() {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use {
            runBlocking { servizi.filo.aggiungi(CosaNelFilo.Domanda("Che ore sono a Tokyo", emptyList())) }
            schermo.runOnIdle { servizi.navigazione.apri(red.filo.app.comune.Navigazione.FILO) }
            schermo.waitUntil(10_000) { quanti("Tokyo") > 0 }
            schermo.onNodeWithText("Che ore sono a Tokyo", substring = true).performTouchInput { longClick() }
            schermo.waitUntil(5_000) { quanti("Togli dal filo") > 0 }
            assertTrue(quanti("Copia") > 0)
        }
    }
}
