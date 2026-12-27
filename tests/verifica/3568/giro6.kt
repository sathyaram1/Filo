package red.filo.app.aree.filo

import android.content.Intent
import android.net.Uri
import android.os.Looper
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.dati.Dati
import red.filo.app.aree.dati.Rimessa
import red.filo.app.aree.dati.lavoriSuiDati
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento

class DiVerificaGiro6 : FiloApp() { override val elenco = listOf(Casa, IlFilo, Dati) }

/** Il filo e la copia dei dati insieme, su un telefono che ha già le sue domande. */
@RunWith(AndroidJUnit4::class)
@Config(application = DiVerificaGiro6::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro6 {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val servizi get() = app.servizi
    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun assesta() = repeat(10) { Thread.sleep(50); shadowOf(Looper.getMainLooper()).idle(); schermo.waitForIdle() }
    private fun cose() = runBlocking { servizi.filo.flusso(300).first() }.map { it.cosa }
    private fun suPisa() = cose().any { (it as? CosaNelFilo.Risposta)?.testo == "Ottanta chilometri" }

    /** Nella copia: la domanda su Pisa con la sua risposta e la sua azione. Qui: un'altra domanda, con lo stesso numero. */
    private fun rimettiSuUnTelefonoUsato() = runBlocking {
        val copia = File(app.cacheDir, "prova/Filo.zip").apply { parentFile!!.mkdirs() }
        val lavori = servizi.lavoriSuiDati
        val pisa = servizi.filo.aggiungi(CosaNelFilo.Domanda("Quanto dista Pisa?"))
        servizi.filo.aggiungi(CosaNelFilo.Risposta("Ottanta chilometri", finita = true, domanda = pisa.id))
        servizi.filo.aggiungi(CosaNelFilo.Azione("Aperte le mappe", disfa = null, annullata = false, domanda = pisa.id))
        lavori.salva(Uri.fromFile(copia)); lavori.aspetta()
        servizi.filo.flusso(300).first().forEach { servizi.filo.togli(it.id) }
        servizi.filo.rimetti(Evento(pisa.id, System.currentTimeMillis(), CosaNelFilo.Domanda("che pianta è?")))
        lavori.leggi(Uri.fromFile(copia)); lavori.aspetta()
        lavori.aggiungi(); lavori.aspetta()
        assertTrue(lavori.rimessa.value.toString(), lavori.rimessa.value is Rimessa.Fatta)
        assertTrue(suPisa())
    }

    private fun nelFilo(cosa: () -> Unit) = ActivityScenario.launch<AttivitaPrincipale>(Intent(app, AttivitaPrincipale::class.java)).use {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("il filo") { siVede("che pianta è?") }
        assesta()
        cosa()
    }

    @Test
    fun `r1 rimessa una copia su un telefono usato, togliere una domanda non porta via la risposta di un'altra`() {
        rimettiSuUnTelefonoUsato()
        nelFilo {
            schermo.onNodeWithText("che pianta è?").performTouchInput { longClick() }
            schermo.onNodeWithText("Togli dal filo").performClick()
            aspetta("tolta") { cose().none { (it as? CosaNelFilo.Domanda)?.testo == "che pianta è?" } }
            assesta()
            assertTrue("sparita anche la risposta su Pisa", suPisa())
        }
    }

    @Test
    fun `r1 rimessa una copia su un telefono usato, un'azione dice ancora la domanda da cui è nata`() {
        rimettiSuUnTelefonoUsato()
        nelFilo {
            schermo.onNodeWithText("Aperte le mappe", substring = true).performClick()
            aspetta("aperta") { siVede("Avevi chiesto") }
            assertTrue("dice un'altra domanda", siVede("Avevi chiesto «Quanto dista Pisa?»"))
        }
    }
}
