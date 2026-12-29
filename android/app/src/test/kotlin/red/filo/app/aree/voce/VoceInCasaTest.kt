package red.filo.app.aree.voce

import android.app.Application
import android.provider.AlarmClock
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.AREE
import red.filo.app.aree.azioni.filtro
import red.filo.app.aree.azioni.installa
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.PRIMA_DEL_TOCCO
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.davanti
import red.filo.app.comune.ferma

/** L'app com'è, con tutte le sue aree: finti sono solo il microfono, la voce che legge, la rete e l'orologio della voce. */
class AppDellaVoce : FiloApp() {
    internal val server = ServerDellaVoce()
    internal val orecchio = OrecchioFinto()
    val rete = MutableSharedFlow<Unit>()
    @Volatile var indietro = 0L

    override val elenco: List<Area> by lazy {
        AREE.map { area ->
            if (area !== Voce) area else AreaVoce { servizi ->
                Attrezzi(
                    router = server.router,
                    cifra = object : Cifra {
                        override fun chiudi(testo: String) = testo.reversed()
                        override fun apri(chiuso: String) = chiuso.reversed()
                    },
                    orecchio = orecchio, parlante = ParlanteFinto(), tornaLaRete = rete, sveglia = {},
                    davanti = davanti(servizi.contesto.applicationContext as Application),
                    telefono = object : Telefono {
                        override suspend fun copiato(): String? = null
                        override fun apriPagina(indirizzo: String) {}
                        override suspend fun dici(testo: String) {}
                    },
                    adesso = { System.currentTimeMillis() - indietro },
                )
            }
        }
    }

    override fun onCreate() {
        WorkManagerTestInitHelper.initializeTestWorkManager(this)
        super.onCreate()
    }
}

/** Dove la voce incontra il resto dell'app: la barra vera, chi risponde davvero, e il filo sullo schermo. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppDellaVoce::class, qualifiers = "w411dp-h891dp-mdpi")
class VoceInCasaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app get() = schermo.activity.application as AppDellaVoce
    private val servizi get() = app.servizi
    private val stato get() = servizi.allaBarra!!.stato.value

    @Before
    fun prepara() {
        shadowOf(app).grantPermissions(android.Manifest.permission.RECORD_AUDIO)
        servizi.impostazioni.scrivi(CHIAVE, ServerDellaVoce.BUONA.reversed())
        schermo.waitUntil("il microfono", 10_000) { schermo.onNodeWithContentDescription("Parla a Filo").isDisplayed() }
    }

    @After
    fun chiudi() {
        app.ferma()
        app.server.close()
    }

    private fun aspetta(cosa: String, vero: () -> Boolean) {
        runCatching { schermo.waitUntil(cosa, 10_000, vero) }.onFailure { throw AssertionError("Aspettavo: $cosa. Stato $stato, nel filo ${nelFilo()}", it) }
    }

    private fun nelFilo() = runBlocking { servizi.filo.flusso(500).first() }
    private fun siLegge(testo: String) = schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty()

    private fun parla() {
        schermo.onNodeWithContentDescription("Parla a Filo").performClick()
        aspetta("il microfono aperto") { app.orecchio.aperto }
        app.orecchio.parla(1.5)
        aspetta("che ascolti") { (stato as? Ascolto.InAscolto)?.registra == true }
    }

    private fun restaAcceso(v: View): Boolean = v.keepScreenOn || v is ViewGroup && (0 until v.childCount).any { restaAcceso(v.getChildAt(it)) }
    private fun restaAcceso(): Boolean = schermo.runOnIdle { restaAcceso(schermo.activity.window.decorView) }

    @Test
    fun `chi corregge la frase detta e la invia legge «Ascolta» sotto la risposta, e mentre parla lo schermo resta acceso`() {
        app.server.sente = { "Quale dei due conviene a 650 euro" }
        parla()
        assertTrue("spento, l'ascolto finirebbe a metà", restaAcceso())
        app.orecchio.taci(2.5)
        aspetta("l'attesa") { stato is Ascolto.InAttesa }
        schermo.onNodeWithContentDescription("Non mandare").performClick()
        aspetta("il testo nella barra") { servizi.bozza.contenuto.value.testo.isNotEmpty() }
        assertFalse("finito di parlare si spegne come sempre", restaAcceso())
        correggeInviaELegge()
    }

    @Test
    fun `chi vuole sempre rileggere prima di inviare legge «Ascolta» lo stesso`() {
        app.server.sente = { "Quale dei due conviene a 650 euro" }
        servizi.impostazioni.scrivi(PARTE_DA_SOLA, false)
        parla()
        app.orecchio.taci(2.5)
        aspetta("il testo nella barra") { servizi.bozza.contenuto.value.testo.isNotEmpty() }
        correggeInviaELegge()
    }

    private fun correggeInviaELegge() {
        schermo.onNode(hasSetTextAction()).performTextReplacement("Quale dei due conviene a 560 euro")
        schermo.onNodeWithContentDescription("Invia").performClick()
        aspetta("la domanda") { nelFilo().any { it.cosa is CosaNelFilo.Domanda } }
        val domanda = nelFilo().first { it.cosa is CosaNelFilo.Domanda }.id
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Risposta("Conviene il primo, che costa meno.", finita = true, domanda = domanda), null) }
        aspetta("«Ascolta» sullo schermo") { siLegge("Ascolta") }
    }

    @Test
    fun `una frase detta senza rete si vede nel filo, e un timer di due ore prima non parte adesso`() {
        app.installa("Orologio", prende = arrayOf(filtro(AlarmClock.ACTION_SET_TIMER)))
        app.indietro = 2 * 60 * 60_000L
        app.server.rete = false
        parla()
        app.orecchio.taci(2.5)
        aspetta("la riga nel filo, sullo schermo") { siLegge("trascrivo appena c'è rete") }

        app.indietro = 0
        app.server.sente = { "Timer dieci minuti." }
        app.server.rete = true
        runBlocking { app.rete.emit(Unit) }
        // Un timer chiede sempre prima di partire, e un sì troppo svelto non vale.
        aspetta("la domanda di conferma") { siLegge("Sì") }
        Thread.sleep(PRIMA_DEL_TOCCO + 100)
        schermo.onNodeWithText("Sì", useUnmergedTree = true).performClick()
        aspetta("che dica che è tardi") { nelFilo().any { (it.cosa as? CosaNelFilo.Azione)?.testo?.startsWith("Il momento è passato") == true } }
        assertEquals("Timer dieci minuti.", nelFilo().firstNotNullOf { it.cosa as? CosaNelFilo.Domanda }.testo)
        var aperto = shadowOf(app).nextStartedActivity
        while (aperto != null) {
            assertFalse(aperto.action == AlarmClock.ACTION_SET_TIMER)
            aperto = shadowOf(app).nextStartedActivity
        }
    }
}
