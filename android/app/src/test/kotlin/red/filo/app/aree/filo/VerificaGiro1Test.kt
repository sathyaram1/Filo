package red.filo.app.aree.filo

import android.content.Intent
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
import androidx.compose.ui.test.click
import androidx.compose.ui.test.swipeDown
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.system.measureTimeMillis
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
    var disfatte = 0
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

private const val ORA = 3_600_000L

@RunWith(AndroidJUnit4::class)
@Config(application = DiVerifica::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro1Test {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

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
    private fun tutto() = schermo.onAllNodes(SemanticsMatcherTesto).fetchSemanticsNodes()
        .filter { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
        .joinToString("\n") { "${it.boundsInRoot} ${it.config[SemanticsProperties.Text].joinToString("|") { t -> t.text.take(160) }}" }
    private fun posti(): Map<String, Float> = schermo.onAllNodes(hasText("voce ", substring = true)).fetchSemanticsNodes()
        .filter { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
        .associate { it.config[SemanticsProperties.Text].first().text to it.positionInRoot.y }
    private fun tocca(evento: Long) {
        val intento = shadowOf(versoIlFilo(schermo.activity, evento)).savedIntent
        schermo.runOnUiThread { androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, intento) }
    }
    private fun eventi() = runBlocking { filo.flusso(20).first() }.map { it.cosa }

    @Test
    fun `r1 due domande partite insieme quando torna la rete - togliere la seconda lascia la risposta della prima`() {
        aggiungi(CosaNelFilo.Domanda("Quanto dista Pisa?"))
        aggiungi(CosaNelFilo.Domanda("Che pianta è questa?"))
        aggiungi(CosaNelFilo.Risposta("Pisa dista 80 chilometri", finita = true))
        aggiungi(CosaNelFilo.Risposta("È un ficus", finita = true))
        apri(); aspetta("È un ficus")
        menuDi("Che pianta è questa?", "Togli dal filo")
        aspetta("Tolta dal filo")
        schermo.waitForIdle()
        println("R1 dopo aver tolto la seconda:\n${tutto()}\n${eventi()}")
        assertTrue("la risposta alla prima domanda resta", eventi().any { (it as? CosaNelFilo.Risposta)?.testo?.startsWith("Pisa") == true })
    }

    @Test
    fun `r1 due comandi partiti insieme - l'azione dice la domanda sua`() {
        aggiungi(CosaNelFilo.Domanda("sveglia alle 7"))
        aggiungi(CosaNelFilo.Domanda("accendi la torcia"))
        aggiungi(CosaNelFilo.Azione("Sveglia messa alle 7:00", Disfa("lenta", "1")))
        aggiungi(CosaNelFilo.Azione("Torcia accesa", Disfa("lenta", "2")))
        apri(); aspetta("Torcia accesa")
        schermo.onNodeWithText("Sveglia messa", substring = true).performClick()
        aspetta("Avevi chiesto")
        println("R1b:\n${tutto()}")
        assertTrue(!siVede("Avevi chiesto «accendi la torcia»"))
    }

    @Test
    fun `r2 annullo lento, tolta e rimessa - resta scritta come annullata`() {
        Lenta.via = CompletableDeferred(); Lenta.disfatte = 0
        aggiungi(CosaNelFilo.Azione("Luce accesa", Disfa("lenta", "1")))
        apri(); aspetta("Luce accesa")
        schermo.onNodeWithText("Luce accesa", substring = true).performClick()
        aspetta("Annulla")
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("La sto annullando")
        menuDi("Luce accesa", "Togli dal filo")
        aspetta("Tolta dal filo")
        println("R2 tolta:\n${tutto()}")
        Lenta.via.complete(true)
        schermo.waitUntil(5_000) { Lenta.disfatte == 1 }
        schermo.waitForIdle()
        println("R2 dopo:\n${tutto()}")
        schermo.onNodeWithText("Rimetti", substring = true).performClick()
        aspetta("Luce accesa")
        schermo.waitForIdle()
        println("R2 rimessa:\n${tutto()}\n${eventi()}")
        assertTrue((eventi().single() as CosaNelFilo.Azione).annullata)
    }

    @Test
    fun `r3 notifica di una risposta tolta, col filo vuoto - nessuna data inventata`() {
        val id = aggiungi(CosaNelFilo.Risposta("una sola", finita = true))
        runBlocking { filo.togli(id) }
        tocca(id)
        aspetta("Questa risposta l'hai tolta")
        println("R3:\n${tutto()}")
        assertTrue(!siVede("1970"))
    }

    @Test
    fun `r4 una parola in fondo a un gruppo grande - il risultato la fa vedere`() {
        riempi(150) { CosaNelFilo.Nota("voce $it, una nota") }
        val righe = (1..90).map { if (it == 80) "Scuola: riunione per il campeggio" else "Calcetto: messaggio numero $it" }
        aggiungi(CosaNelFilo.Gruppo("90 notifiche, fra cui Scuola", 90, righe))
        aggiungi(CosaNelFilo.Nota("dopo il gruppo"))
        val trovata = runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca("campeggio") }.single()
        println("R4 voce: $trovata")
        val dove = trovata.apri as Apertura.Schermata
        schermo.runOnUiThread { servizi.navigazione.apri(dove.nome, dove.argomento) }
        aspetta("90 notifiche")
        schermo.waitForIdle()
        println("R4:\n${tutto()}")
        assertTrue(siVede("campeggio"))
    }

    @Test
    fun `r5 lo stesso risultato toccato di nuovo mentre si scrive porta al filo`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(120); aspetta("voce 120,")
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("voce 120")
        aspettaCheSparisca("voce 120, una nota")
        apri(120)
        schermo.waitForIdle()
        println("R5:\n${tutto()}")
        assertTrue("il risultato porta al filo", siVede("voce 120, una nota"))
    }

    @Test
    fun `r5 la notifica toccata mentre si scrive porta al filo`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        tocca(120); aspetta("voce 120,")
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("una frase a metà")
        aspettaCheSparisca("voce 120, una nota")
        tocca(120)
        schermo.waitForIdle()
        println("R5b:\n${tutto()}")
        assertTrue("la notifica porta al filo", siVede("voce 120, una nota"))
    }

    @Test
    fun `r5 il filo cercato per nome mentre è già davanti si vede`() {
        riempi(30) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(); aspetta("voce 30,")
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("filo")
        aspettaCheSparisca("voce 30,")
        apri()
        schermo.waitForIdle()
        assertTrue("si vede", siVede("voce 30,"))
    }

    @Test
    fun `x spiegazione, link e testi strani`() {
        aggiungi(CosaNelFilo.Domanda("<b>ciao</b> 😀 ${"a".repeat(3000)}"))
        aggiungi(CosaNelFilo.Domanda("   "))
        aggiungi(CosaNelFilo.Risposta("Dentro c'è {{quota fissa|La parte che si paga anche senza consumare}}.", finita = true))
        aggiungi(CosaNelFilo.Risposta("[il foglio](https://esempio.it/a)", finita = true))
        aggiungi(CosaNelFilo.Risposta("[cattivo](intent://x#Intent;end) e [js](javascript:alert(1))", finita = true))
        apri(); aspetta("cattivo")
        println("X:\n${tutto()}")
        schermo.onNodeWithText("il foglio", substring = true, useUnmergedTree = true).performTouchInput { click(Offset(20f, 10f)) }
        schermo.waitForIdle()
        val partito: Intent? = shadowOf(schermo.activity).nextStartedActivity
        println("X link: $partito")
        assertEquals("https://esempio.it/a", partito?.dataString)
        schermo.onNodeWithText("cattivo", substring = true, useUnmergedTree = true).performTouchInput { click(Offset(20f, 10f)) }
        println("X link cattivo: ${shadowOf(schermo.activity).nextStartedActivity}")
        schermo.onNodeWithText("quota fissa", substring = true, useUnmergedTree = true).performTouchInput { click(Offset(100f, 10f)) }
        aspetta("La parte che si paga")
    }

    @Test
    fun `x risposta enorme e domanda enorme`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        val id = aggiungi(CosaNelFilo.Risposta("", finita = false))
        apri(); schermo.waitForIdle()
        val lunga = (1..2000).joinToString("\n") { "riga $it con **qualcosa** e un [link](https://esempio.it/$it)" }
        val tempo = measureTimeMillis { cresce(id, lunga, true); aspetta("riga 1 "); schermo.waitForIdle() }
        println("X enorme: ${lunga.length} caratteri in $tempo ms; Torna ad adesso: ${siVede("Torna ad adesso")}")
        val dopo = measureTimeMillis { trascina(-500f); schermo.waitForIdle() }
        println("X scorre in $dopo ms; torna: ${siVede("Torna ad adesso")}")
    }

    @Test
    fun `x lancio veloce col dito`() {
        riempi(20_000) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(); aspetta("voce 20000")
        repeat(25) {
            lista.performTouchInput { swipeDown(startY = 60f, endY = height - 60f, durationMillis = 60) }
            schermo.waitForIdle()
            if (it % 6 == 0) println("X lancio $it: ${posti().keys.first()}")
        }
        println("X fine: ${posti()}")
        schermo.onNodeWithText("Torna ad adesso").performClick()
        aspetta("voce 20000")
    }

    @Test
    fun `x girare il telefono tiene il punto, e la tolta resta rimettibile`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(); aspetta("voce 300")
        repeat(6) { trascina(600f); schermo.waitForIdle() }
        val primo = posti().keys.elementAt(3)
        menuDi(primo, "Togli dal filo")
        aspetta("Tolta dal filo")
        schermo.waitForIdle()
        val prima = posti()
        schermo.activityRule.scenario.recreate()
        schermo.waitForIdle()
        aspetta("Tolta dal filo")
        println("X girato: $prima\n${posti()}")
        assertEquals(prima, posti())
        schermo.onNodeWithText("Tolta dal filo · Rimetti").performClick()
        aspetta(primo)
        assertEquals(300, runBlocking { filo.flusso(500).first() }.size)
    }

    @Test
    fun `x gruppo che si apre in fondo e che cresce, togli dopo aver scorso`() {
        riempi(50) { CosaNelFilo.Nota("voce $it, una nota") }
        val g = aggiungi(CosaNelFilo.Gruppo("12 notifiche, fra cui Scuola", 12, (1..12).map { "messaggio numero $it" }))
        apri(); aspetta("12 notifiche")
        schermo.onNodeWithText("12 notifiche", substring = true).performClick()
        schermo.waitForIdle()
        println("X gruppo:\n${tutto()}")
        val prima = posti()
        runBlocking { filo.aggiorna(g, CosaNelFilo.Gruppo("13 notifiche, fra cui Scuola", 13, (1..13).map { "messaggio numero $it" })) }
        aspetta("13 notifiche")
        schermo.waitForIdle()
        println("X gruppo cresciuto: ${prima == posti()}\n$prima\n${posti()}")
    }

    @Test
    fun `x risultati di ricerca`() {
        val fonte = servizi.aree.fonti.single { it.nome == "filo" }
        aggiungi(CosaNelFilo.Risposta("Dentro c'è {{quota fissa|La parte che si paga anche senza consumare}} e **grassetto**.", finita = true))
        aggiungi(CosaNelFilo.Risposta("| A | B |\n|---|---|\n| topo | gatto |", finita = true))
        aggiungi(CosaNelFilo.Nota("Perché l'acqua è già là, dell'Università"))
        aggiungi(CosaNelFilo.Nota("x".repeat(500) + " cane " + "y".repeat(500)))
        aggiungi(CosaNelFilo.Nota("Ha pagato 42,50 € a mario.rossi@esempio.it"))
        for (f in listOf("quota", "consumare", "grass", "gatto", "perche", "universita", "acqua", "dell'acqua", "cane", "42,50", "mario rossi", "\"", "*", "OR", "NOT gatto", "", "😀", "acq gia"))
            println("X cerca «$f»: ${runBlocking { fonte.cerca(f) }.map { it.nome + " / " + it.sottotitolo }}")
    }

    @Test
    fun `x indietro dopo due risultati`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(); aspetta("voce 300")
        apri(20); aspetta("voce 20,")
        apri(40); aspetta("voce 40,")
        indietro(); schermo.waitForIdle()
        println("X indietro: ${servizi.navigazione.pila.value} ${posti().keys}")
    }

    private fun quiSiLegge(parola: String): String {
        val nodo = schermo.onAllNodes(hasText(parola, substring = true), useUnmergedTree = true).fetchSemanticsNodes().firstOrNull() ?: return "non disegnata"
        val fondo = lista.fetchSemanticsNode().boundsInRoot.bottom
        val y = nodo.positionInRoot.y
        return "${if (y in 0f..fondo) "si vede" else "fuori"}: y $y alto ${nodo.size.height}, la lista finisce a $fondo"
    }

    private fun tocca(voce: red.filo.app.comune.contratti.VoceDiRicerca) = (voce.apri as Apertura.Schermata).let { schermo.runOnUiThread { servizi.navigazione.apri(it.nome, it.argomento) } }

    @Test
    fun `r4 una parola a metà di un gruppo normale - il risultato la fa vedere`() {
        val righe = (1..64).map { if (it == 45) "Scuola: riunione per il campeggio" else "Calcetto: messaggio numero $it" }
        aggiungi(CosaNelFilo.Gruppo("64 notifiche, fra cui Scuola", 64, righe))
        riempi2(30)
        tocca(runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca("campeggio") }.single())
        aspetta("64 notifiche"); schermo.waitForIdle()
        println("R4 gruppo 64: ${quiSiLegge("campeggio")}")
        assertTrue(quiSiLegge("campeggio").startsWith("si vede"))
    }

    @Test
    fun `r4 una parola in fondo a una risposta lunga - il risultato la fa vedere`() {
        val righe = (1..12).map { b -> "## Parte $b\n" + (1..12).joinToString("\n") { "- voce $b.$it" } + "\n\n| A | B |\n|---|---|\n| ${if (b == 11) "campeggio" else "altro"} | x |" }
        aggiungi(CosaNelFilo.Domanda("dimmi tutto"))
        aggiungi(CosaNelFilo.Risposta(righe.joinToString("\n\n"), finita = true))
        riempi2(30)
        tocca(runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca("campeggio") }.single())
        aspetta("dimmi tutto"); schermo.waitForIdle()
        println("R4 risposta: ${quiSiLegge("campeggio")}")
        assertTrue(quiSiLegge("campeggio").startsWith("si vede"))
    }

    private fun riempi2(quanti: Int) = repeat(quanti) { aggiungi(CosaNelFilo.Nota("dopo $it")) }

    @Test
    fun `r8 un gruppo aperto si riempie mentre si legge sotto - la vista non si sposta`() {
        riempi(30) { CosaNelFilo.Nota("voce $it, una nota") }
        val righe = (1..40).map { "messaggio numero $it" }
        val g = aggiungi(CosaNelFilo.Gruppo("40 notifiche, fra cui Scuola", 40, righe))
        repeat(40) { aggiungi(CosaNelFilo.Nota("voce ${it + 100}, dopo")) }
        apri(g); aspetta("40 notifiche"); schermo.waitForIdle()
        trascina(-700f); schermo.waitForIdle()
        println("R8 prima:\n${tutto()}")
        val prima = posti()
        repeat(3) { n -> runBlocking { filo.aggiorna(g, CosaNelFilo.Gruppo("${41 + n} notifiche, fra cui Scuola", 41 + n, righe + (0..n).map { "nuova $it" })) }; schermo.waitForIdle() }
        schermo.waitUntil(5_000) { siVede("43 notifiche") || runBlocking { true } }
        Thread.sleep(300); schermo.waitForIdle()
        println("R8 dopo:\n$prima\n${posti()}")
        assertEquals(prima, posti())
    }

    @Test
    fun `r6 sessanta eventi con la stessa parola`() {
        riempi(60) { CosaNelFilo.Nota("la spesa numero $it") }
        val n = runBlocking { servizi.aree.fonti.single { it.nome == "filo" }.cerca("spesa") }
        println("R6: ${n.size} risultati, l'ultimo «${n.last().nome}»")
        assertEquals(60, n.size)
    }

    @Test
    fun `r7 indietro dal secondo risultato torna alla base`() {
        riempi(300) { CosaNelFilo.Nota("voce $it, una nota") }
        apri(20); aspetta("voce 20,")
        apri(40); aspetta("voce 40,")
        indietro(); schermo.waitForIdle()
        assertEquals(1, servizi.navigazione.pila.value.size)
    }

    @Test
    fun `x trascinata sulla barra, tasto casa, condividi`() {
        aggiungi(CosaNelFilo.Nota("una nota da portare"))
        apri(); aspetta("una nota da portare")
        val barra = schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInRoot.center
        val nodo = schermo.onNodeWithText("una nota da portare")
        val b = nodo.fetchSemanticsNode().boundsInRoot
        nodo.performTouchInput {
            down(Offset(20f, 20f)); advanceEventTime(700)
            moveTo(Offset(40f, 40f)); moveTo(barra - b.topLeft); up()
        }
        schermo.waitForIdle()
        println("X trascinata: ${servizi.bozza.contenuto.value}")
        assertEquals(1, servizi.bozza.contenuto.value.allegati.size)
        menuDi("una nota da portare", "Condividi")
        println("X condividi: ${shadowOf(schermo.activity).nextStartedActivity}")
        val casa = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        schermo.runOnUiThread { androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, casa) }
        aspettaCheSparisca("una nota da portare")
    }

    private companion object {
        val SemanticsMatcherTesto = androidx.compose.ui.test.SemanticsMatcher.keyIsDefined(SemanticsProperties.Text)
    }
}
