package red.filo.app.aree.filtro

import android.app.Application
import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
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
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.AREE
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.aree.sopraleapp.AttivitaSopra
import red.filo.app.aree.sopraleapp.SopraLeApp
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio

private const val PERCHE = "Di solito non meritano il suono. I messaggi che contano suonano lo stesso."

private object Agisce : Area {
    override val nome = "agisce"
    override fun domande(servizi: Servizi) = object : Domande {
        override suspend fun manda(contenuto: Bozza.Contenuto) {
            val d = servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati))
            servizi.filo.aggiungi(CosaNelFilo.Azione("Ho tolto il suono a Calcetto", domanda = d.id, perche = PERCHE))
            servizi.filo.aggiungi(CosaNelFilo.Risposta("Fatto così", finita = true, domanda = d.id))
        }
    }
}

class ConAgisce : FiloApp() {
    override val elenco = AREE.map { if (it === SopraLeApp || it === Ricerca) it else if (it === Chiedi) Agisce else it.senzaAvvio() }
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConAgisce::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaMenuTest {
    @get:Rule
    val schermo = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi

    @After
    fun ferma() = (app as FiloApp).ferma()

    private fun premi(testo: String) {
        schermo.waitUntil(5_000) { schermo.onAllNodes(hasText(testo, substring = true), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }
        schermo.onNodeWithText(testo, substring = true, useUnmergedTree = true).performTouchInput { longClick() }
    }
    private fun quanti(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().size

    @Test
    fun `nel filo si legge il perché e le voci ci sono tutte, e togli toglie`() {
        runBlocking {
            servizi.filo.aggiungi(CosaNelFilo.Azione("Ho tolto il suono a Calcetto", perche = PERCHE, soloQui = true))
            servizi.filo.aggiungi(CosaNelFilo.Azione("Timer messo"))
        }
        ActivityScenario.launch(AttivitaPrincipale::class.java).use {
            it.onActivity { servizi.navigazione.apri(Navigazione.FILO, null) }
            premi("Ho tolto il suono a Calcetto")
            schermo.onNodeWithText(PERCHE).assertIsDisplayed()
            println("VOCI soloQui: " + listOf("Copia", "Condividi", "Chiedi a Filo", "Togli dal filo", "Oggi,").associateWith(::quanti))
            schermo.onNodeWithText("Togli dal filo").performClick()
            schermo.waitUntil(5_000) { quanti("Tolta dal filo") == 1 }
            premi("Timer messo")
            schermo.onNodeWithText("Copia").assertIsDisplayed()
            assertEquals("senza perché non c'è riga in più", 0, quanti("meritano"))
        }
    }

    @Test
    fun `nella barra sopra le app si legge lo stesso perché, e togli toglie`() {
        val f = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST))
            .create().start().postCreate(null).resume().visible().topActivityResumed(true).windowFocusChanged(true)
        try {
            schermo.onNode(hasSetTextAction()).performTextInput("zittisci calcetto")
            schermo.onNodeWithContentDescription("Invia").performClick()
            premi("Ho tolto il suono a Calcetto")
            schermo.onNodeWithText(PERCHE).assertIsDisplayed()
            for (v in listOf("Copia", "Condividi", "Chiedi a Filo")) assertEquals(v, 1, quanti(v))
            schermo.onNodeWithText("Togli dal filo").performClick()
            schermo.waitUntil(5_000) { runBlocking { servizi.filo.flusso().first() }.none { it.cosa is CosaNelFilo.Azione } }
            assertTrue(runBlocking { servizi.filo.flusso().first() }.any { it.cosa is CosaNelFilo.Risposta })
        } finally {
            f.pause().stop().destroy()
        }
    }
}
