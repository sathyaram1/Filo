package red.filo.app.aree.casa

import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.RiceveDomande
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

/** Per girare si copia in android/app/src/test/kotlin/red/filo/app/aree/casa/. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro2Test {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val comuni = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
    private val telefono = AppFinte(comuni + ('A'..'Z').flatMap { l -> List(3) { appFinta("$l numero $it") } }, comuni.map { it.pacchetto })
    private val altre = object : Area {
        override val nome = "finta"
        override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
        override fun domande(servizi: Servizi) = object : RiceveDomande { override suspend fun manda(domanda: Bozza.Contenuto) {} }
    }
    private lateinit var servizi: ServiziFinti

    @Before
    fun apri() {
        servizi = ServiziFinti(schermo.activity, listOf(Casa, altre), app = telefono)
        servizi.aree.avvia()
        val casa = Casa.schermate(servizi).single()
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
        comuni.forEach { aspetta(it.nome) }
        schermo.mainClock.advanceTimeBy(1_000)
    }

    private fun aspetta(testo: String) = schermo.waitUntil(testo, 5_000) { schermo.onNodeWithText(testo).isDisplayed() }
    private fun centro(testo: String) = schermo.onNodeWithText(testo).fetchSemanticsNode().boundsInRoot.center
    private fun dove(testo: String) = schermo.onNodeWithText(testo, useUnmergedTree = true).fetchSemanticsNode().positionInRoot
    private val inOrdine get() = comuni.map { it.nome }.sortedBy { dove(it).x }
    private fun cheSiVede() = servizi.navigazione.pila.value.last().schermata
    private fun TouchInjectionScope.muovi(verso: Offset) = repeat(20) { moveBy(verso / 20f, 16) }

    private fun trascina(da: String, a: Offset) {
        val strada = a - centro(da)
        schermo.onNodeWithText(da).performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
            muovi(strada)
            up()
        }
    }

    @Test
    fun `r1 spostata due volte di seguito, Rimetti disfa l'ultima e non la prima`() {
        val prima = inOrdine
        trascina(prima[0], centro(prima[2]))
        schermo.waitUntil(5_000) { inOrdine == listOf(prima[2], prima[1], prima[0], prima[3]) }
        aspetta("${prima[0]} ora sta qui · Rimetti")
        val dopoUna = inOrdine
        trascina(prima[0], centro(prima[1]))
        val dopoDue = listOf(prima[2], prima[0], prima[1], prima[3])
        schermo.waitUntil(5_000) { inOrdine == dopoDue }
        schermo.waitForIdle()
        schermo.onNodeWithText("${prima[0]} ora sta qui · Rimetti").performClick()
        schermo.waitUntil(5_000) { inOrdine != dopoDue }
        Thread.sleep(500)
        schermo.waitForIdle()
        assertEquals(dopoUna, inOrdine)
    }

    @Test
    fun `x dall'elenco una app si porta sulla barra, e diventa l'argomento`() {
        val barra = schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInRoot.center
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.TUTTE_LE_APP) }
        aspetta("A numero 1")
        schermo.waitForIdle()
        trascina("A numero 1", barra)
        schermo.waitForIdle()
        assertEquals(listOf(Allegato.Testo("A numero 1")), servizi.bozza.contenuto.value.allegati)
        schermo.onNodeWithText("A numero 1").isDisplayed()
    }

    @Test
    fun `x su e giù di fretta venti volte, la casa resta sana`() {
        repeat(20) { i ->
            schermo.onRoot().performTouchInput { down(Offset(200f, 500f)); repeat(4) { moveBy(Offset(0f, if (i % 2 == 0) -70f else 70f), 10) }; up() }
            if (i % 3 == 0) schermo.waitForIdle()
        }
        schermo.runOnUiThread { servizi.navigazione.allaBase() }
        schermo.waitForIdle()
        aspetta("Telefono")
        assertEquals(Navigazione.CASA, cheSiVede())
        schermo.onNodeWithText("Telefono").performClick()
        assertEquals(listOf("apri Telefono"), telefono.chieste)
    }

    @Test
    fun `x senza nessuna app, e con nomi strani`() {
        telefono.tutte.value = emptyList()
        schermo.waitForIdle()
        schermo.onRoot().performTouchInput { down(Offset(200f, 700f)); muovi(Offset(0f, -400f)); up() }
        schermo.waitForIdle()
        assertEquals(Navigazione.TUTTE_LE_APP, cheSiVede())
        val strani = listOf(appFinta("<b>Grassetto</b>a"), appFinta("🎮 Giochi1"), appFinta("x".repeat(400)), appFinta("Élan"), appFinta("1Password"))
        telefono.tutte.value = strani
        aspetta("<b>Grassetto</b>a")
        aspetta("🎮 Giochi1")
        val ordine = inOrdine(strani).app.map { it.nome.take(5) }
        assertEquals("Élan", ordine.first())
        schermo.onRoot().performTouchInput { down(Offset(150f, 300f)); muovi(Offset(0f, 400f)); advanceEventTime(300); up() }
        schermo.waitForIdle()
        assertEquals(Navigazione.CASA, cheSiVede())
    }

    @Test
    fun `x fermare, togliere, liberare e riammettere dal menu, e la nota nel filo`() {
        fun menu(app: String, voce: String) {
            schermo.onNodeWithText(app).performTouchInput { longClick() }
            schermo.onNodeWithText(voce).performClick()
        }
        menu("Messaggi", "Tienila qui")
        aspetta("Messaggi resta qui · Rimetti")
        menu("Messaggi", "Lasciala libera")
        aspetta("Messaggi non è più ferma qui · Rimetti")
        menu("Messaggi", "Non metterla qui")
        aspetta("Messaggi non sta più qui · Rimetti")
        schermo.waitUntil(5_000) { !schermo.onNodeWithText("Messaggi").isDisplayed() }
        schermo.onNodeWithText("Messaggi non sta più qui · Rimetti").performClick()
        aspetta("Messaggi")
        val note = runBlocking { servizi.filo.flusso(10).first() }
        assertEquals(3, note.size)
        menu("Fai vedere a Filo quali app usi", "Non dirmelo più")
        schermo.waitUntil(5_000) { runBlocking { servizi.filo.flusso(10).first() }.size == 4 }
    }

    @Test
    fun `x scrivere col filo aperto, uscire e tornare`() {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("Il filo di prova")
        val barra = schermo.onNode(hasSetTextAction())
        barra.performClick()
        aspetta("Il filo di prova")
        barra.performTextInput("<script>alert(1)</script> 🎮")
        schermo.waitForIdle()
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
        aspetta("Il filo di prova")
        assertEquals("<script>alert(1)</script> 🎮", servizi.bozza.lasciate.value.single().contenuto.testo)
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
        aspetta("Telefono")
        assertTrue(servizi.bozza.contenuto.value.vuoto)
    }
}
