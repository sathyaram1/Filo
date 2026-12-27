package red.filo.app.aree.filo

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.versoIlFilo

/** Si disfa solo quando glielo si lascia fare. */
private object Lenta : Azione {
    var via = CompletableDeferred<Boolean>()
    @Volatile var disfatte = 0
    override val nome = "lenta"
    override val descrizione = "Lenta"
    override val costo = Costo.SI_DISFA
    override suspend fun esegui(argomenti: JSONObject): EsitoAzione = EsitoAzione.Fatta("fatta", "1")
    override suspend fun annulla(ricevuta: String): Boolean = via.await().also { if (it) disfatte++ }
}

private object CasaDiVerifica : Area {
    override val nome = "casa_di_verifica"
    override fun azioni(servizi: Servizi) = listOf<Azione>(Lenta)
    override fun schermate(servizi: Servizi) = listOf(
        Schermata(Navigazione.CASA) {
            Box(Modifier.fillMaxSize()) {
                BasicText("Casa di prova", Modifier.align(Alignment.Center))
                Barra(servizi.bozza, {}, Modifier.align(Alignment.BottomCenter))
            }
        },
    )
}

class DiVerifica : FiloApp() {
    override val elenco = listOf(CasaDiVerifica, IlFilo)
}

@RunWith(AndroidJUnit4::class)
@Config(application = DiVerifica::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro1 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val filo by lazy { servizi.filo }
    private val lista get() = schermo.onNode(hasScrollToIndexAction())

    private fun aggiungi(cosa: CosaNelFilo): Long = runBlocking { filo.aggiungi(cosa).id }
    private fun apri(evento: Long? = null) = schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO, evento?.toString()) }
    private fun indietro() = schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
    private fun aspetta(testo: String) = schermo.waitUntil("si vede «$testo»", 5_000) { siVede(testo) }
    private fun aspettaCheSparisca(testo: String) = schermo.waitUntil("non si vede più «$testo»", 5_000) { !siVede(testo) }
    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes()
        .any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }

    /** Il pezzo di testo che contiene [parola] sta sullo schermo, e non soltanto dentro una voce che comincia lì. */
    private fun siLegge(parola: String): Boolean {
        val fondo = lista.fetchSemanticsNode().boundsInRoot.bottom
        return schermo.onAllNodes(hasText(parola, substring = true), useUnmergedTree = true).fetchSemanticsNodes().any { it.positionInRoot.y in 0f..fondo }
    }

    private fun trascina(di: Float) = lista.performTouchInput {
        down(if (di > 0) Offset(centerX, 60f) else Offset(centerX, height - 60f))
        repeat(10) { moveBy(Offset(0f, di / 10)) }
        repeat(5) { advanceEventTime(100); moveBy(Offset.Zero) }
        up()
    }

    private fun togli(testo: String) {
        schermo.onNodeWithText(testo, substring = true, useUnmergedTree = true).performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
    }

    private fun note(quante: Int) = runBlocking {
        val adesso = System.currentTimeMillis()
        servizi.archivio.useWriterConnection { c ->
            c.immediateTransaction { for (i in 1..quante) filo.rimetti(Evento(i.toLong(), adesso - (quante - i) * 900_000L, CosaNelFilo.Nota("voce $i, una nota"))) }
        }
    }

    private fun posti(): Map<String, Float> = schermo.onAllNodes(hasText("voce ", substring = true)).fetchSemanticsNodes()
        .filter { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
        .associate { it.config[SemanticsProperties.Text].first().text to it.positionInRoot.y }

    private fun cerca(frase: String) = runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca(frase) }
    private fun toccaIlRisultato(frase: String) {
        val dove = cerca(frase).single().apri as Apertura.Schermata
        schermo.runOnUiThread { servizi.navigazione.apri(dove.nome, dove.argomento) }
    }

    private fun toccaLaNotifica(evento: Long) {
        val intento = shadowOf(versoIlFilo(schermo.activity, evento)).savedIntent
        schermo.runOnUiThread { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, intento) }
    }

    private fun scrivi(testo: String) {
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput(testo)
    }

    private fun cose() = runBlocking { filo.flusso(50).first() }.map { it.cosa }

    @Test
    fun `r1 una parola a metà di un gruppo di 64 notifiche - toccare il risultato la fa vedere`() {
        aggiungi(CosaNelFilo.Gruppo("64 notifiche, fra cui Scuola", 64, (1..64).map { if (it == 45) "Scuola: riunione per il campeggio" else "Calcetto: messaggio numero $it" }))
        repeat(30) { aggiungi(CosaNelFilo.Nota("dopo $it")) }
        toccaIlRisultato("campeggio")
        aspetta("64 notifiche")
        schermo.waitForIdle()
        assertTrue(siLegge("campeggio"))
    }

    @Test
    fun `r1 una parola oltre la sessantesima riga di un gruppo - toccare il risultato la fa vedere`() {
        aggiungi(CosaNelFilo.Gruppo("90 notifiche, fra cui Scuola", 90, (1..90).map { if (it == 80) "Scuola: riunione per il campeggio" else "Calcetto: messaggio numero $it" }))
        repeat(30) { aggiungi(CosaNelFilo.Nota("dopo $it")) }
        toccaIlRisultato("campeggio")
        aspetta("90 notifiche")
        schermo.waitForIdle()
        assertTrue(siLegge("campeggio"))
    }

    @Test
    fun `r1 una parola in fondo a una risposta lunga - toccare il risultato la fa vedere`() {
        val parti = (1..12).map { p -> "## Parte $p\n" + (1..12).joinToString("\n") { "- riga $p.$it" } + "\n\n| A | B |\n|---|---|\n| ${if (p == 11) "campeggio" else "altro"} | x |" }
        aggiungi(CosaNelFilo.Domanda("dimmi tutto"))
        aggiungi(CosaNelFilo.Risposta(parti.joinToString("\n\n"), finita = true))
        repeat(30) { aggiungi(CosaNelFilo.Nota("dopo $it")) }
        toccaIlRisultato("campeggio")
        // Portati alla parola, la domanda in cima sta schermate più su: si aspetta la parola.
        schermo.waitUntil("si legge «campeggio»", 5_000) { siLegge("campeggio") }
        schermo.waitForIdle()
        assertTrue(siLegge("campeggio"))
    }

    @Test
    fun `r2 togliere la seconda di due domande vicine lascia la risposta della prima`() {
        aggiungi(CosaNelFilo.Domanda("Quanto dista Pisa?"))
        aggiungi(CosaNelFilo.Domanda("Che pianta è questa?"))
        aggiungi(CosaNelFilo.Risposta("Pisa dista 80 chilometri", finita = true))
        aggiungi(CosaNelFilo.Risposta("È un ficus", finita = true))
        apri(); aspetta("È un ficus")
        togli("Che pianta è questa?")
        aspetta("Tolta dal filo")
        schermo.waitUntil(5_000) { CosaNelFilo.Domanda("Che pianta è questa?") !in cose() }
        schermo.waitForIdle()
        assertTrue("resta: ${cose()}", cose().any { (it as? CosaNelFilo.Risposta)?.testo?.startsWith("Pisa") == true })
    }

    @Test
    fun `r2 due comandi vicini - un'azione aperta non dice la domanda dell'altra`() {
        aggiungi(CosaNelFilo.Domanda("sveglia alle 7"))
        aggiungi(CosaNelFilo.Domanda("accendi la torcia"))
        aggiungi(CosaNelFilo.Azione("Sveglia messa alle 7:00", Disfa("lenta", "1")))
        aggiungi(CosaNelFilo.Azione("Torcia accesa", Disfa("lenta", "2")))
        apri(); aspetta("Torcia accesa")
        schermo.onNodeWithText("Sveglia messa", substring = true).performClick()
        aspetta("Annulla")
        assertTrue(!siVede("Avevi chiesto «accendi la torcia»"))
    }

    @Test
    fun `r3 un gruppo aperto che si riempie non sposta ciò che si legge sotto`() {
        note(30)
        val righe = (1..40).map { "messaggio numero $it" }
        val gruppo = aggiungi(CosaNelFilo.Gruppo("40 notifiche, fra cui Scuola", 40, righe))
        repeat(40) { aggiungi(CosaNelFilo.Nota("voce ${it + 100}, dopo")) }
        apri(gruppo); aspetta("40 notifiche")
        var giri = 0
        while (posti().size < 6 && giri++ < 20) { trascina(-250f); schermo.waitForIdle() }
        assertTrue("il gruppo sta ancora in cima e si legge sotto: ${posti()}", siVede("40 notifiche") && posti().size >= 4)
        val prima = posti()
        runBlocking { filo.aggiorna(gruppo, CosaNelFilo.Gruppo("43 notifiche, fra cui Scuola", 43, righe + listOf("nuova 1", "nuova 2", "nuova 3"))) }
        aspetta("43 notifiche")
        schermo.waitForIdle()
        assertEquals(prima, posti())
    }

    @Test
    fun `r4 lo stesso risultato toccato di nuovo mentre si scrive porta al filo`() {
        note(300)
        apri(120); aspetta("voce 120,")
        scrivi("voce 120")
        aspettaCheSparisca("voce 120, una nota")
        apri(120)
        schermo.waitForIdle()
        assertTrue(siVede("voce 120, una nota"))
    }

    @Test
    fun `r4 il filo cercato per nome mentre è già davanti si vede`() {
        note(30)
        apri(); aspetta("voce 30,")
        scrivi("filo")
        aspettaCheSparisca("voce 30,")
        apri()
        schermo.waitForIdle()
        assertTrue(siVede("voce 30,"))
    }

    @Test
    fun `r4 la stessa notifica toccata mentre si scrive porta al filo`() {
        note(300)
        toccaLaNotifica(120); aspetta("voce 120,")
        scrivi("una frase a metà")
        aspettaCheSparisca("voce 120, una nota")
        toccaLaNotifica(120)
        schermo.waitForIdle()
        assertTrue(siVede("voce 120, una nota"))
    }

    @Test
    fun `r5 tolta mentre si annulla e poi rimessa, resta scritta come annullata`() {
        Lenta.via = CompletableDeferred()
        Lenta.disfatte = 0
        aggiungi(CosaNelFilo.Azione("Luce accesa", Disfa("lenta", "1")))
        apri(); aspetta("Luce accesa")
        schermo.onNodeWithText("Luce accesa", substring = true).performClick()
        aspetta("Annulla")
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("La sto annullando")
        togli("Luce accesa")
        aspetta("Tolta dal filo")
        schermo.waitUntil(5_000) { cose().isEmpty() }
        Lenta.via.complete(true)
        schermo.waitUntil(5_000) { Lenta.disfatte == 1 }
        schermo.waitForIdle()
        schermo.onNodeWithText("Rimetti", substring = true).performClick()
        schermo.waitUntil(5_000) { cose().isNotEmpty() }
        assertTrue("${cose()}", (cose().single() as CosaNelFilo.Azione).annullata)
    }

    @Test
    fun `r6 la notifica di una risposta tolta, col filo vuoto, non inventa una data`() {
        val id = aggiungi(CosaNelFilo.Risposta("una sola", finita = true))
        runBlocking { filo.togli(id) }
        toccaLaNotifica(id)
        aspetta("l'hai tolta")
        assertTrue(!siVede("1970"))
    }

    @Test
    fun `r7 indietro da un risultato aperto stando nel filo torna alla base`() {
        note(300)
        apri(20); aspetta("voce 20,")
        apri(40); aspetta("voce 40,")
        indietro()
        schermo.waitForIdle()
        assertEquals(1, servizi.navigazione.pila.value.size)
    }

    @Test
    fun `r9 una parola non italiana scritta identica si trova`() {
        val parole = listOf("Сергій", "Київ", "καλημέρα", "Nguyễn", "한국", "perché", "Müller")
        parole.forEach { aggiungi(CosaNelFilo.Nota("ciao $it")) }
        assertEquals(emptyList<String>(), parole.filter { cerca(it).isEmpty() })
    }

    @Test
    fun `r10 un codice fra tre apici su una riga sola si legge e si copia`() {
        assertTrue(red.filo.app.comune.componenti.testoDaCopiare("Scrivi:\n```git status```\ne poi leggi"), "git status" in red.filo.app.comune.componenti.testoDaCopiare("Scrivi:\n```git status```\ne poi leggi"))
    }

    @Test
    fun `r8 sessanta eventi con la stessa parola si trovano tutti, o si dice che ce ne sono altri`() {
        runBlocking { repeat(60) { filo.aggiungi(CosaNelFilo.Nota("la spesa numero $it")) } }
        val trovati = cerca("spesa")
        assertTrue("${trovati.size} risultati, l'ultimo «${trovati.last().nome}»", trovati.size >= 60 || trovati.any { "altr" in it.nome || "altr" in it.sottotitolo.orEmpty() })
    }
}
