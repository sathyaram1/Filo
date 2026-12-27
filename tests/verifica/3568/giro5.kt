package red.filo.app.aree.filo

import android.net.Uri
import android.os.Looper
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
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
import red.filo.app.aree.condividere.Condividere
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Domande

private object ChiRispondeNelGiro5 : Area {
    override val nome = "chi_risponde"
    override fun domande(servizi: Servizi) = object : Domande {
        override suspend fun manda(contenuto: Bozza.Contenuto) { servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati)) }
    }
}

class DiVerificaGiro5 : FiloApp() {
    override val elenco = listOf(Casa, Ricerca, IlFilo, Condividere, ChiRispondeNelGiro5)
}

/** Il filo e gli argomenti veri insieme. Le attese sono quelle vere dell'app: un minuto dopo che una cosa ha lasciato la barra. */
@RunWith(AndroidJUnit4::class)
@Config(application = DiVerificaGiro5::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro5 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun assesta() = repeat(20) { Thread.sleep(50); shadowOf(Looper.getMainLooper()).idle(); schermo.waitForIdle() }
    private fun passano(secondi: Int, finche: () -> Boolean = { false }) {
        val fine = System.currentTimeMillis() + secondi * 1_000L
        while (!finche() && System.currentTimeMillis() < fine) { Thread.sleep(500); shadowOf(Looper.getMainLooper()).idle() }
    }

    private fun apri(siLegge: String) {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta(siLegge) { siVede(siLegge) }
        assesta()
    }

    private fun copia(): Pair<Allegato.Immagine, File> {
        val file = File(File(schermo.activity.filesDir, "allegati").apply { mkdirs() }, "11111111-prova").apply { writeText("foto") }
        return Allegato.Immagine(Uri.fromFile(file).toString(), "image/jpeg") to file
    }

    private fun domande() = runBlocking { servizi.filo.flusso(300).first() }.mapNotNull { it.cosa as? CosaNelFilo.Domanda }

    private fun togliLaDomanda() {
        schermo.onNodeWithText("che pianta è?").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
        aspetta("tolta") { domande().isEmpty() }
    }

    @Test
    fun `r1 tolta una domanda con una foto e usciti dal filo, la copia della foto non resta sul telefono`() {
        val (foto, file) = copia()
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Domanda("che pianta è?", listOf(foto))) }
        apri("che pianta è?")
        togliLaDomanda()
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        assesta()
        assertEquals(Navigazione.CASA, servizi.navigazione.pila.value.last().schermata)
        passano(90) { !file.exists() }
        assertFalse("la foto è ancora sul telefono", file.exists())
    }

    @Test
    fun `r1 tolta appena mandata, una domanda con una foto si rimette con la sua foto`() {
        val (foto, file) = copia()
        apri("Qui resta quello che chiedi")
        schermo.runOnUiThread { servizi.bozza.allega(foto) }
        assesta()
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("che pianta è?")
        aspetta("Chiedi a Filo") { siVede("Chiedi a Filo") }
        schermo.onNodeWithText("Chiedi a Filo").performClick()
        aspetta("nel filo") { domande().singleOrNull()?.allegati == listOf(foto) }
        assesta()
        togliLaDomanda()
        passano(70)
        schermo.onNodeWithText("Rimetti", substring = true).performClick()
        aspetta("rimessa") { domande().singleOrNull()?.allegati == listOf(foto) }
        assertTrue("la foto non c'è più", file.exists())
    }
}
