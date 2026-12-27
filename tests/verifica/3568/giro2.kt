package red.filo.app.aree.filo

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.CosaNelFilo

@RunWith(AndroidJUnit4::class)
@Config(application = DiVerifica::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro2 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val filo by lazy { servizi.filo }

    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true, ignoreCase = true)).fetchSemanticsNodes()
        .any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }

    private fun aspetta(testo: String) = schermo.waitUntil("si vede «$testo»", 5_000) { siVede(testo) }

    /** Tolta e rimessa mentre arrivava: o torna intera, o si vede che manca il resto. */
    @Test
    fun `r1 una risposta tolta e rimessa mentre arriva non sembra finita dove si è fermata`() {
        val domanda = runBlocking { filo.aggiungi(CosaNelFilo.Domanda("quali farmaci non vanno insieme?")) }.id
        val inizio = "Puoi prenderli insieme"
        val intera = "$inizio, ma mai la sera e mai con l'alcol"
        val risposta = runBlocking { filo.aggiungi(CosaNelFilo.Risposta(inizio, finita = false, domanda = domanda)) }.id
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta(inizio)
        schermo.onNodeWithText(inizio, substring = true, useUnmergedTree = true).performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
        aspetta("Tolta dal filo")
        schermo.waitUntil(5_000) { runBlocking { filo.flusso(9).first() }.size == 1 }
        // Chi la scrive va avanti com'è suo dovere, e chi legge ci ripensa subito.
        runBlocking { filo.aggiorna(risposta, CosaNelFilo.Risposta(intera, finita = true, domanda = domanda)) }
        schermo.onNodeWithText("Rimetti", substring = true).performClick()
        aspetta(inizio)
        schermo.waitForIdle()
        val rimessa = runBlocking { filo.flusso(9).first() }.map { it.cosa }.filterIsInstance<CosaNelFilo.Risposta>().single()
        val loDice = rimessa.errore != null || listOf("interrott", "a metà", "resto").any(::siVede)
        assertTrue("torna «${rimessa.testo}», finita ${rimessa.finita}, e niente dice che manca il resto", rimessa.testo == intera || loDice)
    }
}
