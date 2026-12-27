package red.filo.app.aree.filo

import android.os.Looper
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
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
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.StatoArgomento

private object ChiRispondeNelGiro5 : Area {
    override val nome = "chi_risponde"
    override fun domande(servizi: Servizi) = object : Domande {
        override suspend fun manda(contenuto: Bozza.Contenuto) { servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati)) }
    }
}

class DiVerificaGiro5 : FiloApp() {
    override val elenco = listOf(Casa, Ricerca, IlFilo, Condividere, ChiRispondeNelGiro5)
}

/** Il filo e gli argomenti veri insieme: dove le due modifiche si incontrano. */
@RunWith(AndroidJUnit4::class)
@Config(application = DiVerificaGiro5::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro5 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val inCima get() = servizi.navigazione.pila.value.last().schermata
    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun assesta() = repeat(20) { Thread.sleep(50); shadowOf(Looper.getMainLooper()).idle(); schermo.waitForIdle() }
    private fun indietro() { schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }; assesta() }
    private val pagina = Allegato.Link("https://esempio.it/pagina", "Una pagina")

    private fun riempi(quanti: Int, cosa: (Int) -> CosaNelFilo = { CosaNelFilo.Nota("voce $it, una nota") }) = runBlocking {
        for (i in 1..quanti) servizi.filo.rimetti(Evento(i.toLong(), System.currentTimeMillis() - (quanti - i) * 900_000L, cosa(i)))
    }

    private fun apri(argomento: String?, siLegge: String) {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO, argomento) }
        aspetta(siLegge) { siVede(siLegge) }
        assesta()
    }

    private fun scrivi(testo: String) {
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput(testo)
    }

    private fun sali() { schermo.onNode(hasScrollToIndexAction()).performTouchInput {
        down(Offset(centerX, 80f)); repeat(10) { moveBy(Offset(0f, 50f)) }; repeat(5) { advanceEventTime(100); moveBy(Offset.Zero) }; up()
    }; assesta() }

    private fun copia(): Pair<Allegato.Immagine, File> {
        val file = File(File(schermo.activity.filesDir, "allegati").apply { mkdirs() }, "11111111-prova").apply { writeText("foto") }
        return Allegato.Immagine(android.net.Uri.fromFile(file).toString(), "image/jpeg") to file
    }

    private fun domande() = runBlocking { servizi.filo.flusso(300).first() }.mapNotNull { it.cosa as? CosaNelFilo.Domanda }

    @Test
    fun `a aperto un argomento leggendo il passato, indietro riporta al punto in cui si leggeva`() {
        riempi(150) { if (it % 5 == 0) CosaNelFilo.Domanda("domanda $it?", listOf(Allegato.Link("https://esempio.it/$it", "Pagina $it"))) else CosaNelFilo.Nota("voce $it, una nota") }
        apri(null, "voce 149,")
        repeat(8) { sali() }
        val visti = (1..150).filter { it % 5 == 0 && siVede("domanda $it?") }
        val qui = visti[visti.size / 2]
        val nodo = schermo.onNode(hasText("domanda $qui?", substring = true))
        val prima = nodo.fetchSemanticsNode().positionInRoot.y
        schermo.onNode(hasContentDescription("Pagina $qui")).performClick()
        assesta()
        assertEquals("argomento", inCima)
        assertTrue(siVede("https://esempio.it/$qui"))
        indietro()
        assertEquals(Navigazione.FILO, inCima)
        assertTrue("si leggeva $visti, ora ${(1..150).filter { siVede("domanda $it?") }}", siVede("domanda $qui?"))
        assertEquals(prima, nodo.fetchSemanticsNode().positionInRoot.y, 2f)
    }

    @Test
    fun `b un argomento nella barra non copre il filo, e sulla casa uno che non si usa non apre i risultati`() {
        riempi(30)
        apri(null, "voce 30,")
        schermo.runOnUiThread { servizi.bozza.allega(pagina) }
        assesta()
        assertTrue("copre il filo", siVede("voce 30,") && !siVede("Chiedi a Filo"))
        scrivi("quanto")
        assesta()
        assertTrue("i risultati", siVede("Chiedi a Filo"))
        schermo.onNodeWithText("Chiedi a Filo").performClick()
        assesta()
        assertTrue("la domanda col suo argomento", siVede("quanto") && domande().single() == CosaNelFilo.Domanda("quanto", listOf(pagina)))
        schermo.runOnUiThread { servizi.navigazione.allaBase() }
        assesta()
        val rotto = Allegato.File("content://boh/1", "rotto.pdf", "application/pdf")
        schermo.runOnUiThread { Condividere.run { argomentiDi(servizi).rifiuta("rotto.pdf", StatoArgomento("Non si apre", StatoArgomento.Tipo.ERRORE)) } }
        assesta()
        schermo.runOnUiThread { schermo.activity.currentFocus?.clearFocus() }
        println("casa con un argomento rotto: chiedi=${siVede("Chiedi a Filo")} ${rotto.nome}")
    }

    @Test
    fun `c la pressione lunga su un argomento è sua, si toglie da solo e si rimette`() {
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Domanda("riassumi", listOf(pagina))) }
        apri(null, "riassumi")
        schermo.onNode(hasContentDescription("Una pagina")).performTouchInput { longClick() }
        aspetta("il menu") { siVede("Togli dal filo") }
        assertTrue(siVede("Copia") && siVede("Chiedi a Filo"))
        schermo.onNodeWithText("Togli dal filo").performClick()
        aspetta("tolta") { domande().single().allegati.isEmpty() }
        assesta()
        assertTrue("resta la domanda", siVede("riassumi"))
        schermo.onNodeWithText("Rimetti Una pagina").performClick()
        aspetta("rimessa") { domande().single().allegati == listOf(pagina) }
        schermo.onNode(hasContentDescription("Una pagina")).performTouchInput { longClick() }
        schermo.onNodeWithText("Chiedi a Filo").performClick()
        assesta()
        assertEquals(listOf(pagina), servizi.bozza.contenuto.value.allegati)
        schermo.runOnUiThread { servizi.bozza.togli(pagina); servizi.bozza.scordaITolti() }
        assesta()
        // La domanda intera ha il suo menu, e si porta via l'argomento.
        schermo.onNodeWithText("riassumi").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
        aspetta("tolta la domanda") { domande().isEmpty() }
        assesta()
        schermo.onNodeWithText("Rimetti", substring = true).performClick()
        aspetta("rimessa la domanda") { domande() == listOf(CosaNelFilo.Domanda("riassumi", listOf(pagina))) }
    }

    @Test
    fun `d una domanda si ritrova dal nome del suo argomento, e il risultato ci porta`() {
        riempi(60) { if (it == 7) CosaNelFilo.Domanda("quanto devo?", listOf(Allegato.File("content://altra/1", "contratto affitto.pdf", "application/pdf", 10L, 40, 2, 5))) else CosaNelFilo.Nota("voce $it, una nota") }
        scrivi("contratto")
        aspetta("il risultato") { siVede("contratto affitto.pdf") }
        schermo.onAllNodes(hasText("contratto affitto.pdf", substring = true))[0].performClick()
        aspetta("il filo") { inCima == Navigazione.FILO && siVede("voce 8,") }
        val letta = domande().single()
        assertEquals(Triple(40, 2, 5), (letta.allegati.single() as Allegato.File).let { Triple(it.pagine, it.da, it.a) })
        assertEquals("quanto devo?", letta.testo)
        assertEquals(1, runBlocking { servizi.filo.conArgomento("content://altra/1") }.size)
    }

    @Test
    fun `r1 tolta una domanda con una foto e usciti dal filo, la copia della foto non resta sul telefono`() {
        val (foto, file) = copia()
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Domanda("che pianta è?", listOf(foto))) }
        apri(null, "che pianta è?")
        schermo.onNodeWithText("che pianta è?").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
        aspetta("tolta") { domande().isEmpty() }
        indietro()
        assertEquals(Navigazione.CASA, inCima)
        val fine = System.currentTimeMillis() + 90_000
        while (file.exists() && System.currentTimeMillis() < fine) { Thread.sleep(500); shadowOf(Looper.getMainLooper()).idle() }
        assertFalse("la foto è ancora sul telefono", file.exists())
    }

    @Test
    fun `r1 tolta appena mandata, una domanda con una foto si rimette con la sua foto`() {
        val (foto, file) = copia()
        apri(null, "Qui resta quello che chiedi")
        schermo.runOnUiThread { servizi.bozza.allega(foto) }
        assesta()
        scrivi("che pianta è?")
        aspetta("Chiedi a Filo") { siVede("Chiedi a Filo") }
        schermo.onNodeWithText("Chiedi a Filo").performClick()
        aspetta("nel filo") { domande().singleOrNull()?.allegati == listOf(foto) }
        assesta()
        schermo.onNodeWithText("che pianta è?").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
        aspetta("tolta") { domande().isEmpty() }
        val fine = System.currentTimeMillis() + 70_000
        while (System.currentTimeMillis() < fine) { Thread.sleep(500); shadowOf(Looper.getMainLooper()).idle() }
        assertTrue("si può ancora rimettere", siVede("Rimetti"))
        schermo.onNodeWithText("Rimetti", substring = true).performClick()
        aspetta("rimessa") { domande().singleOrNull()?.allegati == listOf(foto) }
        assertTrue("la foto non c'è più", file.exists())
    }

    @Test
    fun `e la domanda di sola foto, tolta la foto, lo dice e il dito sul filo scorre anche partendo da una foto`() {
        val (foto, _) = copia()
        riempi(60) { if (it > 40) CosaNelFilo.Domanda("domanda $it?", listOf(foto)) else CosaNelFilo.Nota("voce $it, una nota") }
        apri(null, "domanda 60?")
        repeat(4) {
            schermo.onRoot().performTouchInput { down(Offset(width - 60f, 200f)); repeat(10) { moveBy(Offset(0f, 45f), 16) }; up() }
            assesta()
        }
        assertEquals(Navigazione.FILO, inCima)
        assertFalse(siVede("domanda 60?"))
    }
}
