package red.filo.app.aree.voce

import android.content.Intent
import android.provider.AlarmClock
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.azioni.filtro
import red.filo.app.aree.azioni.installa
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.ferma
import red.filo.app.comune.mettiDaParte

/** Esplorazione del riallineamento: la voce con le regole arrivate da main. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppDellaVoce::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaTreTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app get() = schermo.activity.application as AppDellaVoce
    private val servizi get() = app.servizi
    private val stato get() = servizi.allaBarra!!.stato.value

    @Before
    fun prepara() {
        shadowOf(app).grantPermissions(android.Manifest.permission.RECORD_AUDIO)
        servizi.impostazioni.scrivi(CHIAVE, ServerDellaVoce.BUONA.reversed())
        app.installa("Orologio", prende = arrayOf(filtro(AlarmClock.ACTION_SET_TIMER)))
        schermo.waitUntil("il microfono", 10_000) { schermo.onNodeWithContentDescription("Parla a Filo").isDisplayed() }
    }

    @After
    fun chiudi() {
        app.ferma()
        app.server.close()
    }

    private fun aspetta(cosa: String, vero: () -> Boolean) {
        runCatching { schermo.waitUntil(cosa, 15_000, vero) }.onFailure { throw AssertionError("Aspettavo: $cosa. Stato $stato, nel filo ${nelFilo()}", it) }
    }

    private fun nelFilo() = runBlocking { servizi.filo.flusso(500).first() }
    private fun siLegge(testo: String) = schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty()

    private fun parla() {
        schermo.onNodeWithContentDescription("Parla a Filo").performClick()
        aspetta("il microfono aperto") { app.orecchio.aperto }
        app.orecchio.parla(1.5)
        aspetta("che ascolti") { (stato as? Ascolto.InAscolto)?.registra == true }
        app.orecchio.taci(2.5)
    }

    private fun timer(): List<Intent> = generateSequence { shadowOf(app).nextStartedActivity }.filter { it.action == AlarmClock.ACTION_SET_TIMER }.toList()

    private fun senzaRete(passati: Long, frase: String) {
        app.indietro = passati
        app.server.rete = false
        parla()
        aspetta("la riga nel filo") { siLegge("trascrivo appena c'è rete") }
        app.indietro = 0
        app.server.sente = { frase }
        app.server.rete = true
        runBlocking { app.rete.emit(Unit) }
    }

    private fun azioni() = nelFilo().mapNotNull { (it.cosa as? CosaNelFilo.Azione)?.testo }

    @Test
    fun `a un timer di due ore prima non parte e lo dice`() {
        senzaRete(2 * 60 * 60_000L, "Timer dieci minuti.")
        aspetta("che dica che è tardi") { azioni().any { it.startsWith("Il momento è passato") } }
        println("VERIFICA a: ${azioni()} conferma=${siLegge("Sì")}")
        assertEquals(0, timer().size)
    }

    @Test
    fun `b un timer di tre ore detto un'ora fa parte col tempo che resta`() {
        senzaRete(60 * 60_000L, "Timer tre ore.")
        aspetta("che lo chieda all'orologio") { azioni().any { it.startsWith("Chiesto all'orologio") } }
        val t = timer()
        println("VERIFICA b: ${azioni()} ${t.map { it.getIntExtra(AlarmClock.EXTRA_LENGTH, 0) }} conferma=${siLegge("Sì")}")
        assertTrue(t.single().getIntExtra(AlarmClock.EXTRA_LENGTH, 0) in 7_100..7_200)
    }

    @Test
    fun `c con la rete un timer detto parte dopo i due secondi, come scritto`() {
        app.server.sente = { "Ehm, timer dieci minuti." }
        parla()
        aspetta("l'attesa") { stato is Ascolto.InAttesa }
        aspetta("che lo chieda all'orologio") { azioni().any { it.startsWith("Chiesto all'orologio") } }
        val t = timer()
        println("VERIFICA c: ${azioni()} ${t.map { it.getIntExtra(AlarmClock.EXTRA_LENGTH, 0) }}")
        assertEquals(600, t.single().getIntExtra(AlarmClock.EXTRA_LENGTH, 0))
    }

    @Test
    fun `d scritta e messa da parte la barra torna vuota col microfono`() {
        val campo = schermo.onNode(hasSetTextAction())
        campo.performClick()
        campo.performTextInput("ricordami di chiamare la")
        schermo.onNodeWithContentDescription("Invia").assertExists()
        schermo.runOnUiThread { servizi.bozza.scrivi("ricordami di chiamare la Bruni"); servizi.mettiDaParte(); servizi.navigazione.allaBase() }
        schermo.waitForIdle()
        aspetta("il microfono") { schermo.onNodeWithContentDescription("Parla a Filo").isDisplayed() }
        assertEquals(0, schermo.onAllNodesWithText("ricordami", substring = true).fetchSemanticsNodes().size)
        // E da lì si parla: la frase detta non si porta dietro quella messa da parte.
        app.server.sente = { "Che ore sono a Tokyo" }
        parla()
        aspetta("la domanda") { nelFilo().any { (it.cosa as? CosaNelFilo.Domanda)?.testo == "Che ore sono a Tokyo" } }
        aspetta("barra vuota") { servizi.bozza.contenuto.value.vuoto }
    }
}
