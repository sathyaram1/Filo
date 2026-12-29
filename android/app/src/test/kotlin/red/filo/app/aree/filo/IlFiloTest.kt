package red.filo.app.aree.filo

import android.content.Intent
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.text.TextLayoutResult
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.math.abs
import kotlin.system.measureTimeMillis
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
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
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.senzaAvvio
import red.filo.app.comune.versoIlFilo
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.AzioneFinta

/** Si disfa come le si dice di volta in volta: tardi, mai, o rompendosi. */
private object Capricciosa : Azione by AzioneFinta("capricciosa") {
    var siPuo = true
    var disfa: suspend () -> Boolean = { true }
    override suspend fun siAnnullaAncora(ricevuta: String) = siPuo
    override suspend fun annulla(ricevuta: String) = disfa()
}

/** Due azioni che si disfano, e l'elenco che un gruppo apre. */
private object AzioniDiProva : Area {
    override val nome = "azioni_di_prova"
    override fun azioni(servizi: Servizi) = listOf(AzioneFinta(), Capricciosa)
    override fun schermate(servizi: Servizi) = listOf(Schermata("elenco_di_prova") { BasicText("Elenco del $it") })
}

class ConIlFilo : FiloApp() {
    override val elenco = listOf(Casa.senzaAvvio(), AzioniDiProva, IlFilo)
}

private const val ORA = 3_600_000L

/** Il filo nella finestra vera, davanti alla casa vera, con l'archivio vero. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConIlFilo::class, qualifiers = "w411dp-h891dp-mdpi")
class IlFiloTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    // Una volta sola: la finestra si può chiedere solo dal filo principale, e i servizi restano quelli.
    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val filo by lazy { servizi.filo }

    private fun aggiungi(cosa: CosaNelFilo): Long = runBlocking { filo.aggiungi(cosa).id }
    private fun cresce(id: Long, testo: String, finita: Boolean = false) = runBlocking { filo.aggiorna(id, CosaNelFilo.Risposta(testo, finita)) }
    private fun apri(evento: Long? = null) = schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO, evento?.toString()) }
    private fun indietro() = schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }

    private fun aspetta(testo: String) = schermo.waitUntil("si vede «$testo»", 5_000) { siVede(testo) }
    private fun aspettaCheSparisca(testo: String) = schermo.waitUntil("non si vede più «$testo»", 5_000) { !siVede(testo) }
    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes()
        .any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }

    private fun dove(testo: String) = schermo.onNodeWithText(testo, substring = true).fetchSemanticsNode().positionInRoot.y
    private val lista get() = schermo.onNode(hasScrollToIndexAction())
    private val fineDellaLista get() = lista.fetchSemanticsNode().boundsInRoot.bottom

    /** Il dito scende di tanto e si ferma prima di staccarsi: nessuna spinta. */
    private fun trascina(di: Float) = lista.performTouchInput {
        down(if (di > 0) Offset(centerX, 60f) else Offset(centerX, height - 60f))
        repeat(10) { moveBy(Offset(0f, di / 10)) }
        repeat(5) { advanceEventTime(100); moveBy(Offset.Zero) }
        up()
    }

    private fun menuDi(testo: String, voce: String) {
        schermo.onNodeWithText(testo, substring = true, useUnmergedTree = true).performTouchInput { longClick() }
        schermo.onNodeWithText(voce).performClick()
    }

    private fun riempi(quanti: Int, cosa: (Int) -> CosaNelFilo) = runBlocking {
        val adesso = System.currentTimeMillis()
        servizi.archivio.useWriterConnection { c ->
            c.immediateTransaction { for (i in 1..quanti) filo.rimetti(Evento(i.toLong(), adesso - (quanti - i) * ORA / 4, cosa(i))) }
        }
    }

    private fun cerca(frase: String) = runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca(frase) }
    private fun toccaIlRisultato(frase: String) = (cerca(frase).single().apri as Apertura.Schermata).let { dove ->
        schermo.runOnUiThread { servizi.navigazione.apri(dove.nome, dove.argomento) }
    }

    private fun scrivi(testo: String) {
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput(testo)
    }

    private fun cose() = runBlocking { filo.flusso(50).first() }.map { it.cosa }

    /** La riga con [parola] è sullo schermo, e non solo dentro un messaggio che comincia lì. */
    private fun siLegge(parola: String): Boolean {
        val fondo = schermo.onAllNodes(hasScrollToIndexAction()).fetchSemanticsNodes().singleOrNull()?.boundsInRoot?.bottom ?: return false
        return schermo.onAllNodes(hasText(parola, substring = true), useUnmergedTree = true).fetchSemanticsNodes()
            .filter { it.layoutInfo.isPlaced }.any { nodo ->
                val posato = mutableListOf<TextLayoutResult>().also { nodo.config[SemanticsActions.GetTextLayoutResult].action!!(it) }.single()
                val riga = posato.getLineForOffset(posato.layoutInput.text.indexOf(parola))
                nodo.positionInRoot.y + posato.getLineTop(riga) >= 0 && nodo.positionInRoot.y + posato.getLineBottom(riga) <= fondo
            }
    }

    /** Dove sta ogni voce visibile, per id del suo testo. */
    private fun posti(): Map<String, Float> = schermo.onAllNodes(hasText("voce ", substring = true)).fetchSemanticsNodes()
        .filter { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
        .associate { it.config[SemanticsProperties.Text].first().text to it.positionInRoot.y }

    @Test
    fun `con ventimila eventi si apre subito, scorre senza salti e ritrova una parola vecchia`() {
        riempi(20_000) { i ->
            when (i % 4) {
                0 -> CosaNelFilo.Domanda("voce $i, una domanda")
                1 -> CosaNelFilo.Risposta("voce $i\n- con un elenco\n- di due righe", finita = true)
                2 -> if (i == 402) CosaNelFilo.Nota("voce $i, il preventivo della caldaia") else CosaNelFilo.Nota("voce $i, una nota")
                else -> CosaNelFilo.Azione("voce $i, un'azione")
            }
        }
        // La prima volta si paga anche il caricamento delle classi: si misura come la vede chi ha già Filo aperto.
        apri(); aspetta("voce 20000"); indietro(); aspettaCheSparisca("voce 20000")
        val apertura = measureTimeMillis { apri(); aspetta("voce 20000") }
        assertTrue("si apre in $apertura ms", apertura < 300)

        var viste = 0
        repeat(80) {
            val prima = posti()
            trascina(500f)
            schermo.waitForIdle()
            val dopo = posti()
            val mosse = prima.keys.intersect(dopo.keys).map { dopo.getValue(it) - prima.getValue(it) }
            assertTrue("qualcosa resta sullo schermo: $prima, $dopo", mosse.isNotEmpty())
            assertTrue("al giro $it si muove tutto insieme, quanto il dito: $mosse\n$prima\n$dopo",mosse.all { m -> abs(m - mosse[0]) < 1.5f && m in 440f..501f })
            viste += (dopo.keys - prima.keys).size
        }
        assertTrue("se ne sono caricati altri pezzi: $viste", viste > PASSO * 2)

        cerca("prepara")
        for ((frase, quante) in listOf("caldaia" to 1, "preventivo cald" to 1, "v" to MOSTRATI + 1)) {
            val tempo = measureTimeMillis { assertEquals(quante, cerca(frase).size) }
            assertTrue("«$frase» in $tempo ms", tempo < 100)
        }
        assertEquals("oltre il tetto lo dice", "Ce ne sono altri: aggiungi una parola", cerca("v").last().nome)
        toccaIlRisultato("caldaia")
        aspetta("il preventivo della caldaia")
        assertTrue("con intorno ciò che c'era", siVede("voce 401") && siVede("voce 403"))
        schermo.onNodeWithText("Torna ad adesso").performClick()
        aspetta("voce 20000")
        schermo.onNodeWithText("Torna ad adesso").assertDoesNotExist()
    }

    @Test
    fun `una risposta che cresce mentre si legge più su non sposta niente, e finita lo dice`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        val id = aggiungi(CosaNelFilo.Risposta("Comincio", finita = false))
        apri()
        aspetta("Comincio")
        for (strada in listOf(300f, 8_000f)) {
            repeat((strada / 500).toInt().coerceAtLeast(1)) { trascina(minOf(strada, 500f)) }
            schermo.waitForIdle()
            val prima = posti()
            repeat(6) { n -> cresce(id, "Comincio" + "\n- ancora".repeat((n + 1) * 5)); schermo.waitForIdle() }
            aggiungi(CosaNelFilo.Nota("arrivata dopo"))
            schermo.waitForIdle()
            assertEquals(prima, posti())
            cresce(id, "Comincio")
        }
        schermo.onNodeWithText("Torna ad adesso").assertIsDisplayed()
        cresce(id, "Finita\n- davvero", finita = true)
        aspetta("È arrivata una risposta")
        schermo.onNodeWithText("È arrivata una risposta").performClick()
        aspetta("Finita")
        aspettaCheSparisca("È arrivata una risposta")
    }

    @Test
    fun `in fondo la risposta si segue finché la domanda arriva in cima, e un dito la ferma`() {
        riempi(50) { CosaNelFilo.Nota("voce $it, una nota") }
        apri()
        aspetta("voce 50")
        aggiungi(CosaNelFilo.Domanda("Com'è andata?"))
        val id = aggiungi(CosaNelFilo.Risposta("", finita = false))
        aspetta("Com'è andata?")
        cresce(id, "Riga" + "\n- ancora".repeat(8) + "\n- ultima")
        aspetta("ultima")
        schermo.waitForIdle()
        assertTrue("la coda si vede", siVede("ultima") && siVede("Com'è andata?"))
        cresce(id, "Riga" + "\n- ancora".repeat(200) + "\n- lontana")
        aspetta("lontana")
        schermo.waitForIdle()
        assertTrue("si legge dall'inizio: ${dove("Com'è andata?")}", siVede("Com'è andata?") && dove("Com'è andata?") in -1f..80f)
        trascina(-200f)
        schermo.waitForIdle()
        val ferma = dove("Riga")
        cresce(id, "Riga" + "\n- ancora".repeat(260) + "\n- fine", finita = true)
        aspetta("fine")
        schermo.waitForIdle()
        assertEquals(ferma, dove("Riga"))
    }

    @Test
    fun `una domanda nuova riporta in fondo anche chi leggeva il passato`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(5)
        aspetta("voce 5,")
        aggiungi(CosaNelFilo.Domanda("Che ore sono?"))
        aspetta("Che ore sono?")
        assertTrue(!siVede("voce 5,"))
    }

    @Test
    fun `un'azione aperta si annulla, e se non riesce resta com'era e si riprova`() {
        aggiungi(CosaNelFilo.Domanda("accendi in cucina"))
        aggiungi(CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina")))
        aggiungi(CosaNelFilo.Azione("App aperta"))
        val luce = servizi.aree.azioni.filterIsInstance<AzioneFinta>().single()
        luce.siDisfa = false
        apri()
        aspetta("Luce accesa in cucina")
        schermo.onNodeWithText("Annulla").assertDoesNotExist()
        schermo.onNodeWithText("App aperta", substring = true).performClick()
        aspetta("Questa non si può annullare")
        schermo.onNodeWithText("Luce accesa in cucina", substring = true).performClick()
        aspetta("Avevi chiesto «accendi in cucina»")
        aspetta("Annulla")
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("Non sono riuscito ad annullarla: è rimasta com'era")
        schermo.onNodeWithText("Annullata").assertDoesNotExist()
        luce.siDisfa = true
        schermo.onNodeWithText("Riprova").performClick()
        aspetta("Annullata")
        schermo.onNodeWithText("Riprova").assertDoesNotExist()
        assertTrue(runBlocking { filo.flusso(9).first() }.any { (it.cosa as? CosaNelFilo.Azione)?.annullata == true })
    }

    @Test
    fun `una parola di una riga fa partire la sua azione, e la riga resta della sua domanda e si annulla`() {
        val domanda = aggiungi(CosaNelFilo.Domanda("accendi la luce"))
        val cucina = Seguito("Cucina", "accendi_luce", """{"stanza":"cucina"}""")
        aggiungi(CosaNelFilo.Azione("In quale stanza?", seguiti = listOf(cucina, cucina.copy(testo = "Sala")), daScegliere = true, domanda = domanda))
        apri()
        aspetta("Sala")
        schermo.onNodeWithText("Cucina").performClick()
        aspetta("Luce accesa in cucina")
        aspettaCheSparisca("In quale stanza?")
        schermo.onNodeWithText("Luce accesa in cucina", substring = true).performClick()
        aspetta("Avevi chiesto «accendi la luce»")
        aspetta("Annulla")
        assertEquals(domanda, (cose().filterIsInstance<CosaNelFilo.Azione>().single()).domanda)
    }

    @Test
    fun `dove c'è «Annulla» il tocco apre la riga, le parole non ne prendono il posto, e annullata dice cosa resta da fare`() {
        val apre = Seguito("Apri", "accendi_luce", """{"stanza":"sala"}""")
        aggiungi(CosaNelFilo.Azione("Evento preparato", Disfa("accendi_luce", "1", dopo = "Toglilo dal calendario"), tocco = apre, seguiti = listOf(apre)))
        apri()
        aspetta("Evento preparato")
        schermo.onNodeWithText("Apri").assertDoesNotExist()
        schermo.onNodeWithText("Evento preparato", substring = true).performClick()
        aspetta("Annulla")
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("Toglilo dal calendario")
    }

    @Test
    fun `ciò che si toglie si rimette finché non si esce, poi non c'è più`() {
        val domanda = aggiungi(CosaNelFilo.Domanda("una cosa privata"))
        aggiungi(CosaNelFilo.Risposta("te la spiego", finita = true))
        aggiungi(CosaNelFilo.Nota("una nota"))
        runBlocking { servizi.archivio.frasi().aggiungi(RigaFrase(testo = "una cosa privata", allegati = "[]", scritta = 1, evento = domanda, perche = ErroreModello.RETE)) }
        apri()
        aspetta("parte appena c'è rete")
        fun frasi() = runBlocking { servizi.archivio.frasi().tutte().first() }.map { it.testo }
        val tutte = cose()

        menuDi("una cosa privata", "Togli dal filo")
        aspetta("Tolta dal filo · Rimetti")
        aspettaCheSparisca("te la spiego")
        schermo.waitUntil(5_000) { cose() == tutte.takeLast(1) && frasi().isEmpty() }
        assertEquals("e la ricerca non la trova", 0, runBlocking { filo.cerca("privata") }.size)

        schermo.onNodeWithText("Tolta dal filo · Rimetti").performClick()
        aspetta("te la spiego")
        schermo.waitUntil(5_000) { cose() == tutte && frasi() == listOf("una cosa privata") }

        menuDi("te la spiego", "Togli dal filo")
        aspetta("Tolta dal filo · Rimetti")
        assertTrue("togliere la risposta lascia la domanda", siVede("una cosa privata"))
        indietro()
        aspettaCheSparisca("una nota")
        apri()
        aspetta("una nota")
        schermo.onNodeWithText("Tolta dal filo · Rimetti").assertDoesNotExist()
        assertEquals(listOf(tutte[0], tutte[2]), cose())
    }

    @Test
    fun `una tabella si copia da sola, tutta la risposta senza segni, e Chiedi a Filo la mette nella barra`() {
        aggiungi(CosaNelFilo.Risposta("Ecco **qui**\n\n| Farmaco | Effetto |\n|---|---|\n| Uno | sonno |", finita = true))
        apri()
        aspetta("Ecco qui")
        val appunti = schermo.activity.getSystemService(android.content.ClipboardManager::class.java)
        fun copiato() = appunti.primaryClip!!.getItemAt(0).text.toString()
        menuDi("sonno", "Copia")
        assertEquals("Farmaco: Uno, Effetto: sonno", copiato())
        menuDi("Ecco qui", "Copia")
        assertEquals("Ecco qui\nFarmaco: Uno, Effetto: sonno", copiato())
        menuDi("Ecco qui", CHIEDI_A_FILO)
        assertEquals(listOf(Allegato.Testo("Ecco qui\nFarmaco: Uno, Effetto: sonno")), servizi.bozza.contenuto.value.allegati)
        schermo.waitForIdle()
        assertTrue("e si continua a leggerla", siVede("sonno"))
    }

    @Test
    fun `il filo vuoto lo dice, e scritto nella barra lascia il posto ai risultati`() {
        apri()
        aspetta("Qui resta quello che chiedi e quello che faccio")
        scrivi("bussola")
        schermo.waitForIdle()
        assertTrue(!siVede("Qui resta quello"))
        schermo.runOnUiThread { servizi.bozza.scrivi("") }
        aspetta("Qui resta quello")
    }

    @Test
    fun `il dito in giù dalla casa fa scendere il filo, appena mosso torna su, e indietro lo chiude`() {
        aggiungi(CosaNelFilo.Nota("una nota"))
        schermo.waitForIdle()
        fun giu(quanto: Float) = schermo.onRoot().performTouchInput {
            down(Offset(centerX, 200f))
            repeat(10) { moveBy(Offset(0f, quanto / 10)) }
            repeat(5) { advanceEventTime(100); moveBy(Offset.Zero) }
            up()
        }
        giu(40f)
        schermo.waitForIdle()
        assertEquals(1, servizi.navigazione.pila.value.size)
        giu(450f)
        aspetta("una nota")
        assertEquals(Navigazione.FILO, servizi.navigazione.pila.value.last().schermata)
        schermo.onNode(hasSetTextAction()).assertIsDisplayed()
        assertTrue("sta sopra la barra", dove("una nota") < schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInRoot.top)
        indietro()
        aspettaCheSparisca("una nota")
        assertEquals(1, servizi.navigazione.pila.value.size)
    }

    @Test
    fun `la notifica di una risposta porta al suo inizio, e se è stata tolta lo dice`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        fun tocca(evento: Long) {
            val intento = shadowOf(versoIlFilo(schermo.activity, evento)).savedIntent
            schermo.runOnUiThread { androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, intento) }
        }
        tocca(120)
        aspetta("voce 120,")
        assertTrue(siVede("voce 119,") && siVede("voce 121,"))
        runBlocking { filo.togli(40) }
        tocca(40)
        aspetta("Questa risposta l'hai tolta")
        assertTrue(dove("voce 39,") < dove("l'hai tolta") && dove("l'hai tolta") < dove("voce 41,"))
        indietro()
        schermo.waitForIdle()
        assertEquals("dalla notifica si torna alla casa", 1, servizi.navigazione.pila.value.size)
    }

    @Test
    fun `tolta l'unica risposta del filo, la sua notifica lo dice senza inventare un giorno`() {
        val id = aggiungi(CosaNelFilo.Risposta("una sola", finita = true))
        runBlocking { filo.togli(id) }
        apri(id)
        aspetta("Questa risposta l'hai tolta")
        assertTrue(!siVede("1970"))
    }

    @Test
    fun `un risultato porta alla parola cercata, anche in fondo a un gruppo o in una tabella`() {
        val messaggi = (1..90).map { if (it == 80) "Scuola: riunione per il campeggio" else "Scuola: messaggio numero $it" }
        aggiungi(CosaNelFilo.Gruppo("90 notifiche, fra cui Scuola", 90, messaggi))
        val parti = (1..12).map { p -> "## Parte $p\n" + "- una riga\n".repeat(12) + "\n| A | B |\n|---|---|\n| ${if (p == 8) "traghetto" else "altro"} | x |" }
        aggiungi(CosaNelFilo.Risposta(parti.joinToString("\n\n"), finita = true))
        aggiungi(CosaNelFilo.Risposta("Il viaggio:\n" + "riga\n".repeat(80) + "e il {{molo|dove attracca la nave}}", finita = true))
        repeat(30) { aggiungi(CosaNelFilo.Nota("dopo $it")) }
        for ((frase, parola) in listOf("scuola campeggio" to "campeggio", "traghetto" to "traghetto", "attracca" to "molo")) {
            toccaIlRisultato(frase)
            schermo.waitUntil("si legge «$parola»", 5_000) { siLegge(parola) }
            schermo.waitForIdle()
            assertTrue("«$parola» resta sullo schermo", siLegge(parola))
        }
        trascina(400f); trascina(400f)
        schermo.waitForIdle()
        val prima = dove("Il viaggio")
        aggiungi(CosaNelFilo.Nota("arrivata"))
        schermo.waitForIdle()
        assertEquals("arrivati, non ci si torna da soli", prima, dove("Il viaggio"))
    }

    @Test
    fun `di due domande mandate insieme, togliere una non porta via la risposta dell'altra`() {
        val pisa = aggiungi(CosaNelFilo.Domanda("Quanto dista Pisa?"))
        aggiungi(CosaNelFilo.Domanda("Che pianta è questa?"))
        aggiungi(CosaNelFilo.Risposta("Pisa dista 80 chilometri", finita = true))
        aggiungi(CosaNelFilo.Azione("Sveglia messa"))
        apri()
        aspetta("Sveglia messa")
        schermo.onNodeWithText("Sveglia messa", substring = true).performClick()
        aspetta("Questa non si può annullare")
        assertTrue("non si sa quale delle due l'ha chiesta", !siVede("Avevi chiesto"))
        menuDi("Che pianta è questa?", "Togli dal filo")
        aspetta("Tolta dal filo")
        schermo.waitUntil(5_000) { cose().size == 3 }
        assertTrue("${cose()}", CosaNelFilo.Risposta("Pisa dista 80 chilometri", finita = true) in cose())

        // Chi scrive la risposta dice di chi è: allora la domanda si porta via la sua, e solo quella.
        val monet = aggiungi(CosaNelFilo.Domanda("Chi era Monet?"))
        aggiungi(CosaNelFilo.Risposta("Pisa ha una torre", finita = true, domanda = pisa))
        aggiungi(CosaNelFilo.Risposta("Un pittore", finita = true, domanda = monet))
        aspetta("Un pittore")
        menuDi("Chi era Monet?", "Togli dal filo")
        aspettaCheSparisca("Un pittore")
        assertTrue("${cose()}", cose().any { (it as? CosaNelFilo.Risposta)?.testo == "Pisa ha una torre" })
    }

    @Test
    fun `un gruppo che si riempie sopra ciò che si legge non lo sposta`() {
        val righe = (1..40).map { "messaggio numero $it" }
        riempi(30) { CosaNelFilo.Nota("voce $it, una nota") }
        val gruppo = aggiungi(CosaNelFilo.Gruppo("40 notifiche, fra cui Scuola", 40, righe))
        repeat(40) { aggiungi(CosaNelFilo.Nota("voce ${it + 100}, dopo")) }
        apri(gruppo)
        aspetta("40 notifiche")
        repeat(20) { if (posti().size < 8) { trascina(-100f); schermo.waitForIdle() } }
        val prima = posti()
        assertTrue("il gruppo sta ancora in cima: $prima", siVede("40 notifiche") && prima.size >= 8)
        runBlocking { filo.aggiorna(gruppo, CosaNelFilo.Gruppo("43 notifiche, fra cui Scuola", 43, righe + listOf("nuova 1", "nuova 2", "nuova 3"))) }
        aspetta("43 notifiche")
        schermo.waitForIdle()
        assertEquals(prima, posti())
    }

    @Test
    fun `chiedere mentre si scrive il punto del filo che si ha già davanti lo fa rivedere`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        for ((punto, testo) in listOf(120L to "voce 120,", null to "voce 300,")) {
            apri(punto)
            aspetta(testo)
            scrivi("voce")
            aspettaCheSparisca(testo)
            apri(punto)
            aspetta(testo)
        }
    }

    @Test
    fun `le notifiche che restano sul telefono aprono il loro elenco, e dal filo non si copiano né si mandano`() {
        aggiungi(CosaNelFilo.Gruppo("64 notifiche, fra cui Scuola", 64, emptyList(), "2026-12-22", schermata = "elenco_di_prova", soloQui = true))
        toccaIlRisultato("scuola")
        aspetta("64 notifiche")
        assertTrue("chi ha un elenco suo non si srotola qui", !siVede("e altre"))
        schermo.onNodeWithText("64 notifiche", substring = true).performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo tutte e 64").assertIsDisplayed()
        for (voce in listOf("Copia", "Condividi", CHIEDI_A_FILO)) schermo.onNodeWithText(voce).assertDoesNotExist()
        indietro()
        schermo.waitForIdle()
        schermo.onNodeWithText("64 notifiche", substring = true).performClick()
        aspetta("Elenco del 2026-12-22")
        indietro()
        aspetta("64 notifiche")
    }

    @Test
    fun `le notifiche di ieri ritrovate adesso non spostano chi sta su adesso`() {
        riempi(60) { CosaNelFilo.Nota("voce $it, una nota") }
        apri()
        aspetta("voce 60,")
        schermo.waitForIdle()
        val prima = posti()
        runBlocking { filo.aggiungi(CosaNelFilo.Gruppo("3 notifiche", 3, emptyList()), System.currentTimeMillis() - 5 * ORA) }
        schermo.waitForIdle()
        assertEquals(prima, posti())
    }

    @Test
    fun `scritto e cancellato nella barra, si riprende a leggere dal punto di prima`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(120)
        aspetta("voce 120,")
        repeat(3) { trascina(300f) }
        schermo.waitForIdle()
        val prima = posti()
        scrivi("bussola")
        schermo.waitUntil("i risultati lo coprono", 5_000) { posti().isEmpty() }
        schermo.runOnUiThread { servizi.bozza.scrivi("") }
        schermo.waitUntil("si rivede", 5_000) { posti().isNotEmpty() }
        schermo.waitForIdle()
        assertEquals(prima, posti())
    }

    @Test
    fun `un'azione che si rompe mentre la si disfa lo dice, e passato il suo momento non si offre più`() {
        Capricciosa.siPuo = true
        Capricciosa.disfa = { error("si è rotta") }
        aggiungi(CosaNelFilo.Azione("Timer partito", Disfa("capricciosa", "1")))
        apri()
        aspetta("Timer partito")
        schermo.onNodeWithText("Timer partito", substring = true).performClick()
        aspetta("Annulla")
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("Non sono riuscito ad annullarla: è rimasta com'era")
        schermo.onNodeWithText("Timer partito", substring = true).performClick()
        aspettaCheSparisca("Non sono riuscito")
        Capricciosa.siPuo = false
        schermo.onNodeWithText("Timer partito", substring = true).performClick()
        aspetta("Non si può più annullare")
        for (comando in listOf("Annulla", "Riprova")) schermo.onNodeWithText(comando).assertDoesNotExist()
    }

    @Test
    fun `tolta mentre la si annulla e poi rimessa, un'azione resta scritta come annullata`() {
        val finita = CompletableDeferred<Boolean>()
        Capricciosa.siPuo = true
        Capricciosa.disfa = { finita.await() }
        aggiungi(CosaNelFilo.Azione("Luce accesa", Disfa("capricciosa", "1")))
        apri()
        aspetta("Luce accesa")
        schermo.onNodeWithText("Luce accesa", substring = true).performClick()
        aspetta("Annulla")
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("La sto annullando")
        menuDi("Luce accesa", "Togli dal filo")
        aspetta("Tolta dal filo, la sto annullando… · Rimetti")
        finita.complete(true)
        aspetta("Tolta dal filo · Rimetti")
        schermo.onNodeWithText("Tolta dal filo · Rimetti").performClick()
        aspetta("Annullata")
        assertTrue("${cose()}", (cose().single() as CosaNelFilo.Azione).annullata)
    }

    @Test
    fun `un link di una risposta si apre col tocco, e la pressione lunga vale per lui solo`() {
        aggiungi(CosaNelFilo.Risposta("[orari del museo](https://esempio.it/orari)", finita = true))
        apri()
        aspetta("orari del museo")
        val sulLink = Offset(4f, 8f)
        val link = schermo.onNodeWithText("orari del museo", useUnmergedTree = true)
        link.performTouchInput { click(sulLink) }
        schermo.waitForIdle()
        val aperto = shadowOf(schermo.activity).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW to "https://esempio.it/orari", aperto?.action to aperto?.dataString)

        link.performTouchInput { longClick(sulLink) }
        schermo.onNodeWithText("Copia").performClick()
        assertEquals("https://esempio.it/orari", schermo.activity.getSystemService(android.content.ClipboardManager::class.java).primaryClip!!.getItemAt(0).text)
        link.performTouchInput { longClick(sulLink) }
        schermo.onNodeWithText("Condividi").performClick()
        val mandato = shadowOf(schermo.activity).nextStartedActivity.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
        assertEquals("https://esempio.it/orari", mandato?.getStringExtra(Intent.EXTRA_TEXT))
        link.performTouchInput { longClick(sulLink) }
        schermo.onNodeWithText(CHIEDI_A_FILO).performClick()
        assertEquals(listOf(Allegato.Link("https://esempio.it/orari", "orari del museo")), servizi.bozza.contenuto.value.allegati)
    }
}

private object DomandeDiProva : Area {
    override val nome = "domande_di_prova"
    val finte = DomandeFinte()
    override fun domande(servizi: Servizi) = finte
}

class ConLeDomande : FiloApp() {
    override val elenco = listOf(Casa.senzaAvvio(), DomandeDiProva, IlFilo)
}

/** Con un'area che manda le domande, sotto i messaggi c'è ciò che dice lei. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConLeDomande::class, qualifiers = "w411dp-h891dp-mdpi")
class IlFiloConLeDomandeTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `una conferma si dà dal filo, e una domanda a cui si sta rispondendo non aspetta la rete`() {
        val servizi = (schermo.activity.application as FiloApp).servizi
        val domanda = runBlocking {
            servizi.filo.aggiungi(CosaNelFilo.Domanda("scrivi a Persona Inventata")).id.also {
                servizi.archivio.frasi().aggiungi(RigaFrase(testo = "scrivi", allegati = "[]", scritta = 1, evento = it, perche = ErroreModello.RETE))
            }
        }
        var dette = 0
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        schermo.waitUntil(5_000) { schermo.onAllNodes(hasText("scrivi a Persona Inventata")).fetchSemanticsNodes().isNotEmpty() }
        schermo.onNodeWithText("parte appena c'è rete", substring = true).assertDoesNotExist()
        DomandeDiProva.finte.stati.value = mapOf(domanda to SottoIlMessaggio("Mandare il messaggio?", risposte = listOf(VoceDiMenu("Sì") { dette++ }, VoceDiMenu("No") {})))
        schermo.waitUntil(5_000) { schermo.onAllNodes(hasText("Mandare il messaggio?")).fetchSemanticsNodes().isNotEmpty() }
        schermo.onNodeWithText("Sì").performClick()
        assertEquals(1, dette)
    }
}

/** Con Filo chiuso il tocco su una notifica passa da un'altra strada: la finestra nasce con quella richiesta. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConIlFilo::class, qualifiers = "w411dp-h891dp-mdpi")
class IlFiloDaUnaNotificaTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    @Test
    fun `toccata con Filo chiuso porta al suo punto, e riaperto dalle app recenti Filo riparte dalla casa`() {
        val app = ApplicationProvider.getApplicationContext<FiloApp>()
        val servizi = app.servizi
        runBlocking { for (i in 1..60) servizi.filo.rimetti(Evento(i.toLong(), System.currentTimeMillis() - (60 - i) * ORA, CosaNelFilo.Nota("voce $i, una nota"))) }
        val tocco = shadowOf(versoIlFilo(app, 20)).savedIntent
        ActivityScenario.launch<AttivitaPrincipale>(tocco).use {
            schermo.waitUntil(5_000) { schermo.onAllNodes(hasText("voce 20,", substring = true)).fetchSemanticsNodes().isNotEmpty() }
            assertEquals(2, servizi.navigazione.pila.value.size)
        }
        servizi.navigazione.allaBase()
        ActivityScenario.launch<AttivitaPrincipale>(Intent(tocco).addFlags(Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)).use {
            schermo.onNode(hasSetTextAction()).assertIsDisplayed()
            schermo.onNodeWithText("voce 20,", substring = true).assertDoesNotExist()
            assertEquals(1, servizi.navigazione.pila.value.size)
        }
    }
}
