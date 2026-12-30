package red.filo.app.aree.sopraleapp

import android.app.Application
import android.content.Intent
import android.os.Looper
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.browser.Browser
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.filo.IlFilo
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Servizi
import red.filo.app.comune.TelefonoVero
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio

/** La barra sopra un'altra app, col browser: chi risponde mette un link nella risposta. */
class SopraColBrowser : FiloApp() {
    override val elenco = listOf(
        Casa.senzaAvvio(), Ricerca, IlFilo, Browser, SopraLeApp,
        object : Area {
            override val nome = "risponde_con_un_link"
            override fun domande(servizi: Servizi) = object : Domande {
                override suspend fun manda(contenuto: Bozza.Contenuto, quando: Long?): Long? {
                    val domanda = servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati))
                    servizi.filo.aggiungi(CosaNelFilo.Risposta("[orari del museo](https://museo.it/orari)", finita = true, domanda = domanda.id))
                    return domanda.id
                }
            }
        },
    )
}

@RunWith(AndroidJUnit4::class)
@Config(application = SopraColBrowser::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro4Sopra {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi
    private val campo get() = schermo.onNode(hasSetTextAction())

    @Before
    fun prepara() {
        runBlocking { servizi.impostazioni.scrivi(Browser.BLOCCA, false) }
    }

    @After
    fun ferma() = (app as FiloApp).ferma()

    private fun chiama(prova: (AttivitaSopra) -> Unit) {
        val finestra = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).create()
        finestra.start().postCreate(null).resume().visible().topActivityResumed(true).windowFocusChanged(true)
        try {
            schermo.waitForIdle()
            prova(finestra.get())
        } finally {
            finestra.pause().stop().destroy()
        }
    }

    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); vero() }
    private fun siLegge(testo: String) = aspetta(testo) { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty() }

    /** Dove si va: la pagina nel browser di Filo, o l'intento che esce verso un altro. */
    private fun dovePorta(sua: AttivitaSopra): String {
        var fuori: Intent? = null
        aspetta("si apre da qualche parte") {
            fuori = fuori ?: shadowOf(sua).nextStartedActivity
            fuori != null
        }
        return fuori!!.component?.className ?: "fuori da Filo: ${fuori!!.action} ${fuori!!.dataString}"
    }

    @Test
    fun `r1 un link nella risposta letta sopra un'altra app si apre nel browser di Filo`() = chiama { sua ->
        campo.performTextInput("a che ora apre?")
        schermo.onNodeWithContentDescription("Invia").performClick()
        siLegge("orari del museo")
        schermo.onNodeWithText("orari del museo", useUnmergedTree = true).performTouchInput { click(Offset(4f, 8f)) }
        assertEquals(FiloSopraLApp::class.java.name, dovePorta(sua))
        assertEquals("https://museo.it/orari", Browser.di(servizi).pagine.inCima()?.indirizzo)
    }

    /** Il tocco su «Cerca sul web» sotto una domanda a cui Filo non può rispondere finisce qui. */
    @Test
    fun `r1 «Cerca sul web» sotto una domanda ferma apre la ricerca nel browser di Filo`() {
        schermo.runOnUiThread { TelefonoVero(servizi.contesto).cercaSulWeb("orari del museo") }
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500))
        assertNull("esce da Filo", shadowOf(app).nextStartedActivity?.action)
        aspetta("la ricerca") { "museo" in Browser.di(servizi).pagine.inCima()?.indirizzo.orEmpty() }
    }

    @Test
    fun `r2 il gesto dell'assistente su una pagina aperta in Filo porta alla sua barra, e la pagina resta`() {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { casa ->
            Browser.apri(servizi, "https://museo.it/")
            aspetta("la pagina") { Browser.di(servizi).pagine.inCima()?.davanti == true }
            casa.moveToState(Lifecycle.State.STARTED)
            Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).create().also { assertTrue(it.get().isFinishing) }.destroy()
            casa.moveToState(Lifecycle.State.RESUMED)
            schermo.waitForIdle()
            assertEquals(Browser.PAGINA, servizi.navigazione.pila.value.last().schermata)
        }
    }

    @Test
    fun `esplora un indirizzo scritto sopra un'altra app si apre nel browser di Filo`() = chiama { sua ->
        campo.performTextInput("museo.it")
        siLegge("Vai a museo.it")
        siLegge("Chiedi a Filo")
        schermo.onNodeWithText("Vai a museo.it").performClick()
        assertEquals(FiloSopraLApp::class.java.name, dovePorta(sua))
        assertEquals("https://museo.it/", Browser.di(servizi).pagine.inCima()?.indirizzo)
    }
}
