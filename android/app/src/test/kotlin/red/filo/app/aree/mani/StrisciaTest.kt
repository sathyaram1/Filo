package red.filo.app.aree.mani

import android.app.Application
import android.content.ComponentName
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.finti.ServiziFinti

/** La conferma che solo un dito può dare, l'interruttore che nasce spento, e cosa resta su disco. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class StrisciaTest {
    /** La finestra vuota delle prove di Compose, che il manifesto dell'app non dichiara. */
    @get:Rule(order = 0)
    val finestra = object : ExternalResource() {
        override fun before() {
            val app = ApplicationProvider.getApplicationContext<Application>()
            shadowOf(app.packageManager).addActivityIfNotPresent(ComponentName(app, ComponentActivity::class.java))
        }
    }

    @get:Rule(order = 1)
    val schermo = createComposeRule()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val risposte = mutableListOf<Any>()
    private val comandi = object : Comandi {
        override fun alt() { risposte += "ferma" }
        override fun ferma() { risposte += "chiudi" }
        override fun riprendi() { risposte += "riprendi" }
        override fun mandaVia() {}
        override fun passi() {}
        override fun maiPiu() {}
        override fun cambia(pacchetto: String) {}
        override fun rispondi(domanda: Stato, risposta: Any) { risposte += risposta }
    }

    private fun manda(testo: String) = Stato.Domanda("Chat Finta", Richiesta(true, "Tocco «Invia»", "Manda a Giulia", testo, "a Giulia", perche = "Perché sì"), 0)
    private fun premi(testo: String) = schermo.onNodeWithText(testo).performTouchInput { click() }

    @Test
    fun `la conferma non ha niente che un programma possa premere, e si apre solo dopo un attimo`() {
        schermo.mainClock.autoAdvance = false
        schermo.setContent { Striscia(manda("arrivo alle 9"), comandi) }
        schermo.mainClock.advanceTimeBy(100)
        premi("Manda a Giulia")
        schermo.mainClock.advanceTimeBy(100)
        assertEquals(emptyList<Any>(), risposte)
        schermo.mainClock.advanceTimeBy(1_000)
        schermo.onNodeWithText("Manda a Giulia").assert(SemanticsMatcher.keyNotDefined(SemanticsActions.OnClick))
        premi("Manda a Giulia")
        schermo.mainClock.advanceTimeBy(100)
        assertEquals(listOf<Any>(true), risposte)
    }

    @Test
    fun `un testo lungo si legge tutto prima di poter dire sì`() {
        schermo.setContent { Striscia(manda("riga lunga da leggere\n".repeat(400)), comandi, pronta = true) }
        schermo.onNodeWithText("Scorri: il testo continua").assertExists()
        premi("Manda a Giulia")
        assertEquals(emptyList<Any>(), risposte)
        schermo.onNode(hasScrollAction()).performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 1_000_000f) }
        schermo.waitForIdle()
        premi("Manda a Giulia")
        assertEquals(listOf<Any>(true), risposte)
    }

    @Test
    fun `coperta da un'altra app non si può approvare`() {
        schermo.setContent { Striscia(manda("arrivo alle 9"), comandi, coperta = true, pronta = true) }
        premi("Manda a Giulia")
        assertEquals(emptyList<Any>(), risposte)
        schermo.onNodeWithText("Un'altra app copre questa domanda: chiudila per rispondere").assertExists()
    }

    @Test
    fun `l'interruttore nasce spento, e senza il permesso di Android torna spento e restituisce tutto`() {
        val servizi = ServiziFinti(app)
        val pezzo = ComponentName(app.packageName, "red.filo.app.aree.mani.ServizioMani")
        fun stato() = app.packageManager.getComponentEnabledSetting(pezzo)
        Accesso.guarda(servizi)
        assertEquals(Accesso.Come.SPENTO, Accesso.come.value)
        assertFalse(app.packageManager.getServiceInfo(pezzo, PackageManager.MATCH_DISABLED_COMPONENTS).enabled)

        var aperta: String? = null
        Accesso.accendi(servizi) { aperta = it.action }
        assertEquals(Settings.ACTION_ACCESSIBILITY_SETTINGS, aperta)
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_ENABLED, stato())
        Accesso.torna(servizi)
        assertEquals("tornato senza averlo dato", PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, stato())
        assertFalse(Accesso.consentito(servizi))

        Accesso.accendi(servizi) {}
        Settings.Secure.putString(app.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, "altra.app/.Servizio:${pezzo.flattenToString()}")
        Accesso.torna(servizi)
        assertEquals(Accesso.Come.ACCESO, Accesso.come.value)
        Accesso.spegni(servizi)
        assertEquals(Accesso.Come.SPENTO, Accesso.come.value)
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, stato())
        // Riacceso dalla pagina di Android, senza aver letto le tre righe: Filo non lo prende per un sì.
        Accesso.guarda(servizi)
        assertEquals(Accesso.Come.SPENTO, Accesso.come.value)
    }

    @Test
    fun `nel filo, che sta su disco, resta l'app e quanti passi, mai ciò che c'era scritto`() {
        val servizi = ServiziFinti(app)
        servizi.impostazioni.scrivi(Portineria.SCELTE, """{"$CHAT":"USA"}""")
        val telefono = TelefonoFinto(schermata = schermata(titolo("Giulia Bruni"), testo("un segreto fra noi"), elencoCheScorre(testo("uno"))))
        val ambito = CoroutineScope(Dispatchers.Default + Job())
        val motore = Mani.motore(servizi, telefono, InsegnaFinta(), ambito)
        val gruppo = runBlocking {
            motore.compito("Prova") { scorri(leggi().schermo!!.elementi.first { it.ruolo == Ruolo.ELENCO }) }
            withTimeout(10_000) { servizi.filo.flusso().first { it.isNotEmpty() } }.single().cosa as CosaNelFilo.Gruppo
        }
        ambito.cancel()
        assertEquals("$CHAT, 1 passo", gruppo.titolo)
        assertTrue(gruppo.soloQui)
        assertFalse("$gruppo", "segreto" in "$gruppo" || "Giulia" in "$gruppo")
        assertEquals(1, Mani.registri.value.single { it.id == gruppo.riferimento }.passi.size)
    }

    @Test
    fun `Cosa vede qui Filo, chiesto mentre un altro compito è in pausa, prende il suo posto`() {
        val servizi = ServiziFinti(app)
        servizi.impostazioni.scrivi(Portineria.SCELTE, """{"$CHAT":"USA","finta.altra":"USA"}""")
        val telefono = TelefonoFinto(schermata = chat())
        val ambito = CoroutineScope(Dispatchers.Default + Job())
        val motore = Mani.motore(servizi, telefono, InsegnaFinta(), ambito)
        Mani.collegato.value = motore
        try {
            runBlocking {
                ambito.launch { motore.compito("Prova") { leggi(); awaitCancellation() } }
                withTimeout(10_000) { motore.stato.first { it == Stato.Lavora(CHAT) } }
                telefono.succede(Interruzione.TOCCO)
                assertTrue(motore.stato.value is Stato.Pausa)
                Mani.visto.value = null
                Mani.guarda(servizi, "finta.altra")
                assertEquals("finta.altra", withTimeout(10_000) { Mani.visto.first { it != null } }!!.app)
            }
        } finally {
            motore.ferma()
            Mani.collegato.value = null
            Mani.visto.value = null
            ambito.cancel()
        }
    }
}
