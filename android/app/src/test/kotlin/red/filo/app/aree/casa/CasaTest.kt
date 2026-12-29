package red.filo.app.aree.casa

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.swipeUp
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.EsitoApertura
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.mettiDaParte
import red.filo.app.finti.AppFinte
import red.filo.app.finti.FonteDiProposteFinta
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta
import red.filo.app.finti.propostaFinta

class SenzaAree : FiloApp() {
    override val elenco = emptyList<Area>()
}

/** La casa sotto il dito, in una finestra vera con un telefono finto dentro. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class CasaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val comuni = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
    private val telefono = AppFinte(comuni + ('A'..'Z').flatMap { l -> List(3) { appFinta("$l numero $it") } }, comuni.map { it.pacchetto })
    private val mandate = mutableListOf<Bozza.Contenuto>()

    /** Il filo e chi risponde, come li porteranno le altre aree. */
    private val altre = object : Area {
        override val nome = "finta"
        override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
        override fun domande(servizi: Servizi) = object : Domande { override suspend fun manda(contenuto: Bozza.Contenuto) { mandate += contenuto } }
        override fun proposte(servizi: Servizi) = listOf(daDire)
    }
    private val daDire = FonteDiProposteFinta()
    private lateinit var servizi: ServiziFinti

    @Before
    fun apri() {
        servizi = ServiziFinti(schermo.activity.application, listOf(Casa, Ricerca, altre), app = telefono)
        servizi.aree.avvia()
        val casa = Casa.schermate(servizi).single()
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
        comuni.forEach { aspetta(it.nome) }
        // L'elenco si prepara quando la casa è ferma.
        schermo.mainClock.advanceTimeBy(1_000)
    }

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun aspetta(testo: String) = schermo.waitUntil(testo, 5_000) { schermo.onNodeWithText(testo).isDisplayed() }
    private fun nonSiVede(testo: String) = schermo.waitUntil("$testo non si vede più", 5_000) { !schermo.onNodeWithText(testo).isDisplayed() }
    private fun premiALungo(testo: String) = schermo.onNodeWithText(testo).performTouchInput { longClick() }
    private fun indietro() = schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }

    /** Anche di ciò che si sta ancora muovendo, che chi legge lo schermo non trova. */
    private fun dove(testo: String) = schermo.onNodeWithText(testo, useUnmergedTree = true).fetchSemanticsNode().positionInRoot
    private fun cheSiVede() = servizi.navigazione.pila.value.last().schermata
    private val inOrdine get() = comuni.map { it.nome }.sortedBy { dove(it).x }
    private val barra get() = schermo.onNode(hasSetTextAction())

    private fun TouchInjectionScope.muovi(verso: Offset) = repeat(20) { moveBy(verso / 20f, 16) }

    /** Dal nome di una all'altra, dopo la pressione lunga. */
    private fun trascina(da: String, a: Offset) {
        val strada = a - schermo.onNodeWithText(da).fetchSemanticsNode().boundsInRoot.center
        schermo.onNodeWithText(da).performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
            muovi(strada)
            up()
        }
    }

    @Test
    fun `un tocco apre l'app, e se non si apre la casa lo dice`() {
        schermo.onNodeWithText("Fotocamera").performClick()
        assertEquals(listOf("apri Fotocamera"), telefono.chieste)
        telefono.esito = EsitoApertura.NON_SI_APRE
        schermo.onNodeWithText("Messaggi").performClick()
        aspetta("Messaggi adesso non si apre")
    }

    @Test
    fun `il menu di un'app porta le sue voci, e le scorciatoie solo se il telefono le dà`() {
        premiALungo("Telefono")
        for (voce in listOf("Chiedi a Filo", "Tienila qui", "Non metterla qui", "Informazioni", "Disinstalla")) schermo.onNodeWithText(voce).assertIsDisplayed()
        schermo.onNodeWithText("Nuova chiamata").assertDoesNotExist()
        schermo.onNodeWithText("Disinstalla").performClick()
        assertEquals(listOf("disinstalla Telefono"), telefono.chieste)

        telefono.conScorciatoie = listOf("Nuova chiamata")
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        schermo.waitUntil(5_000) {
            premiALungo("Telefono")
            schermo.onNodeWithText("Nuova chiamata").isDisplayed().also { if (!it) indietro() }
        }
        schermo.onNodeWithText("Nuova chiamata").performClick()
        assertTrue("scorciatoia Nuova chiamata" in telefono.chieste)
    }

    @Test
    fun `trascinata su un'altra si scambiano di posto, e la riga rimette com'era`() {
        val prima = inOrdine
        trascina(prima[0], schermo.onNodeWithText(prima[2]).fetchSemanticsNode().boundsInRoot.center)
        aspetta("${prima[0]} ora sta qui · Rimetti")
        assertEquals(listOf(prima[2], prima[1], prima[0], prima[3]), inOrdine)
        schermo.onNodeWithText("${prima[0]} ora sta qui · Rimetti").performClick()
        schermo.waitUntil(5_000) { inOrdine == prima }
    }

    @Test
    fun `una cosa portata sulla barra è l'argomento della domanda, che parte con lei`() {
        trascina("Messaggi", barra.fetchSemanticsNode().boundsInRoot.center)
        assertEquals(listOf(Allegato.Testo("Messaggi")), servizi.bozza.contenuto.value.allegati)
        barra.assertIsFocused()
        barra.performTextInput("a cosa serve?")
        schermo.onNodeWithContentDescription("Invia").performClick()
        schermo.waitUntil(5_000) { mandate.isNotEmpty() }
        assertEquals(listOf(Bozza.Contenuto("a cosa serve?", listOf(Allegato.Testo("Messaggi")))), mandate)
        aspetta("Il filo di prova")
        indietro()
        nonSiVede("Il filo di prova")
    }

    @Test
    fun `un allegato che non si può usare resta nella barra senza coprire la risposta, e uscendo la libera`() {
        val rotto = Allegato.File("content://altra.app/gita.mp4", "gita.mp4", "video/mp4")
        servizi.bozza.allega(rotto)
        servizi.bozza.segna(rotto.chi, StatoArgomento("Il video non lo so leggere", StatoArgomento.Tipo.ERRORE))
        barra.performTextInput("dove siamo stati?")
        schermo.onNodeWithContentDescription("Invia").performClick()
        aspetta("Il filo di prova")
        assertEquals(listOf(rotto), servizi.bozza.contenuto.value.allegati)
        servizi.mettiDaParte()
        assertTrue("la barra è vuota", servizi.bozza.contenuto.value.vuoto)
        assertEquals(listOf(rotto), FrasiAMeta(servizi.contesto).tutte.first().allegati)
    }

    @Test
    fun `l'elenco segue il dito, si ferma con lui, e torna giù se si cambia idea`() {
        val prima = schermo.onRoot()
        prima.performTouchInput { down(Offset(200f, 700f)); muovi(Offset(0f, -300f)) }
        schermo.mainClock.advanceTimeBy(1_000)
        val aMeta = dove("A numero 0").y
        assertTrue("a metà: $aMeta", aMeta in 400f..700f)
        schermo.mainClock.advanceTimeBy(1_000)
        assertEquals("il dito è fermo", aMeta, dove("A numero 0").y)
        prima.performTouchInput { muovi(Offset(0f, 150f)); advanceEventTime(300); up() }
        nonSiVede("A numero 0")
        assertEquals(Navigazione.CASA, cheSiVede())

        prima.performTouchInput { down(Offset(200f, 700f)); muovi(Offset(0f, -300f)); advanceEventTime(300); up() }
        aspetta("A numero 0")
        schermo.waitUntil(5_000) { dove("A numero 0").y < 100f }
        assertEquals(Navigazione.TUTTE_LE_APP, cheSiVede())
    }

    @Test
    fun `nell'elenco il dito in giù scorre, e solo in cima riporta alla casa`() {
        schermo.onNodeWithText("Telefono").performTouchInput { swipeUp(startY = centerY, endY = centerY - 500f) }
        aspetta("A numero 0")
        schermo.waitForIdle()
        schermo.onNodeWithContentDescription("Lettera M").performTouchInput { down(center); up() }
        aspetta("M numero 0")
        schermo.onRoot().performTouchInput { down(Offset(150f, 300f)); muovi(Offset(0f, 200f)); advanceEventTime(300); up() }
        schermo.waitForIdle()
        assertEquals(Navigazione.TUTTE_LE_APP, cheSiVede())
        schermo.onNodeWithContentDescription("Lettera A").performTouchInput { down(center); up() }
        aspetta("A numero 0")
        schermo.onRoot().performTouchInput { down(Offset(150f, 300f)); muovi(Offset(0f, 400f)); advanceEventTime(300); up() }
        nonSiVede("A numero 0")
        assertEquals(Navigazione.CASA, cheSiVede())
    }

    private val siFermaIndietro get() = schermo.activity.onBackPressedDispatcher.hasEnabledCallbacks()

    @Test
    fun `giù apre il filo, indietro lo chiude, e dalla casa esce solo se Filo non è la casa del telefono`() {
        schermo.onRoot().performTouchInput { down(Offset(200f, 300f)); muovi(Offset(0f, 400f)); up() }
        aspetta("Il filo di prova")
        assertEquals(Navigazione.FILO, cheSiVede())
        indietro()
        nonSiVede("Il filo di prova")
        assertEquals("Filo è un'app come le altre", false, siFermaIndietro)

        servizi.permessi.stati[Permesso.CASA] = StatoPermesso.DATO
        schermo.activityRule.scenario.moveToState(Lifecycle.State.STARTED)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        schermo.waitForIdle()
        assertEquals("Filo è la casa", true, siFermaIndietro)
        indietro()
        schermo.onNodeWithText("Telefono").assertIsDisplayed()
        assertEquals(false, schermo.activity.isFinishing)
    }

    /** Che non si veda lo prova il telefono finto (CasaSulTelefonoTest): qui le immagini non si disegnano. */
    @Test
    fun `col filo aperto un tocco dove stava un'app non la apre`() {
        val dovEra = schermo.onNodeWithText("Telefono").fetchSemanticsNode().boundsInRoot.center
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("Il filo di prova")
        schermo.waitForIdle()
        schermo.onRoot().performTouchInput { down(dovEra); up() }
        schermo.waitForIdle()
        assertEquals(emptyList<String>(), telefono.chieste)
    }

    @Test
    fun `un'app installata, spenta o tolta compare e sparisce dall'elenco da sola`() {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
        aspetta("A numero 0")
        telefono.tutte.value = telefono.tutte.value!! + appFinta("Abaco") + appFinta("Abaco", lavoro = true)
        aspetta("lavoro")
        telefono.tutte.value = telefono.tutte.value!!.filter { it.nome != "Abaco" }
        nonSiVede("lavoro")
    }

    @Test
    fun `un'app portata fuori dall'elenco prende il posto su cui la si lascia`() {
        val posto = schermo.onNodeWithText("Messaggi").fetchSemanticsNode().boundsInRoot.center
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
        aspetta("A numero 1")
        schermo.waitForIdle()
        trascina("A numero 1", posto)
        aspetta("A numero 1 ora sta qui · Rimetti")
        assertEquals(Navigazione.CASA, cheSiVede())
        schermo.onNodeWithText("Messaggi").assertDoesNotExist()
    }

    @Test
    fun `una frase a metà lascia la barra vuota, e il primo tocco la ritrova`() {
        barra.performClick()
        barra.performTextInput("ricordami di chiamare la")
        // Un'altra app, poi di nuovo la casa.
        schermo.runOnUiThread { servizi.mettiDaParte(); servizi.navigazione.allaBase() }
        schermo.waitForIdle()
        barra.assertIsNotFocused()
        assertTrue(servizi.bozza.contenuto.value.vuoto)
        schermo.onNodeWithText("Telefono").assertIsDisplayed()

        fun giu(n: androidx.compose.ui.semantics.SemanticsNode, p: Int) { println(" ".repeat(p) + n.boundsInRoot + n.config.filter { it.key.name in setOf("Text", "EditableText", "InputText", "ContentDescription", "Focused") }.map { it.key.name + "=" + it.value }); n.children.forEach { f -> giu(f, p + 1) } }
        fun guarda(cosa: String) { schermo.waitForIdle(); println("GUARDA $cosa bozza=${servizi.bozza.contenuto.value}"); giu(generateSequence(barra.fetchSemanticsNode()) { n -> n.parent }.last(), 0) }
        guarda("prima")
        barra.performClick()
        guarda("dopo")
        aspetta("ricordami di chiamare la")
        schermo.onNodeWithText("ricordami di chiamare la").performClick()
        assertEquals("ricordami di chiamare la", servizi.bozza.contenuto.value.testo)
        barra.assertIsFocused()
        indietro()
        barra.assertIsNotFocused()
        schermo.onNodeWithText("Telefono").assertIsDisplayed()
    }

    @Test
    fun `toccare la barra con l'elenco aperto lo chiude e lascia scrivere`() {
        barra.performClick()
        schermo.onNodeWithText("Tutte le app").performClick()
        aspetta("A numero 0")
        barra.assertIsNotFocused()
        barra.performClick()
        schermo.waitForIdle()
        assertEquals(Navigazione.CASA, cheSiVede())
        barra.assertIsFocused()
        schermo.onNodeWithText("Tutte le app").assertIsDisplayed()
    }

    @Test
    fun `incolla e chiedi mette nella barra ciò che è copiato, e senza niente di copiato non c'è`() {
        // Prima di toccarla sopra il campo c'è chi ascolta la pressione lunga.
        fun apriMenu() = schermo.onRoot().performTouchInput { longClick(barra.fetchSemanticsNode().boundsInRoot.center) }
        apriMenu()
        schermo.onNodeWithText("Incolla e chiedi").assertDoesNotExist()
        indietro()
        schermo.runOnUiThread { schermo.activity.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("", "https://esempio.it/orari")) }
        schermo.waitForIdle()
        schermo.runOnUiThread { schermo.activity.currentFocus?.clearFocus(); servizi.navigazione.allaBase() }
        schermo.waitForIdle()
        apriMenu()
        schermo.onNodeWithText("Incolla e chiedi").performClick()
        schermo.waitUntil(5_000) { servizi.bozza.contenuto.value.allegati.isNotEmpty() }
        assertEquals(listOf(Allegato.Link("https://esempio.it/orari")), servizi.bozza.contenuto.value.allegati)
        assertEquals("non parte da sola", emptyList<Bozza.Contenuto>(), mandate)
    }

    @Test
    fun `la riga compare senza spostare le app, il tocco fa ciò che dice, e spinta via sparisce`() {
        val app = dove("Telefono")
        val testo = "Filo ha finito i crediti · Ricarica"
        var toccata = 0
        daDire.proposte.value = listOf(propostaFinta(testo) { toccata++ })
        aspetta(testo)
        assertEquals(app, dove("Telefono"))
        schermo.onNodeWithText(testo).performClick()
        schermo.waitUntil(5_000) { toccata == 1 }
        schermo.onNodeWithText(testo).performTouchInput { swipeRight() }
        schermo.waitUntil(5_000) { runBlocking { servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first() }.size == 1 }
        nonSiVede(testo)
        assertEquals(app, dove("Telefono"))
    }

    @Test
    fun `ogni gesto si fa anche col lettore di schermo`() {
        val vie = schermo.onNodeWithText("Telefono").fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions)!!.associate { it.label to it.action }
        assertTrue(vie.keys.toString(), vie.keys.containsAll(listOf("Apri tutte le app", "Apri il filo", "Scambia con Messaggi")))
        schermo.runOnUiThread { vie.getValue("Apri tutte le app")() }
        aspetta("A numero 0")
    }
}
