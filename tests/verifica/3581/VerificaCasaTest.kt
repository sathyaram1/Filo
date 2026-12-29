package red.filo.app.aree.voce

import android.app.Application
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.compose.runtime.remember
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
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
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Cifra
import red.filo.app.comune.Telefono
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.davanti
import red.filo.app.comune.ferma
import red.filo.app.finti.MicrofonoFinto

internal val serverDellaCasa by lazy { ServerDellaVoce() }
internal val orecchioDellaCasa = OrecchioFinto()

/** L'app com'è, con tutte le sue aree: di finto ci sono solo il microfono, la voce e il server che trascrive. */
class AppConLaVoce : FiloApp() {
    override val elenco: List<Area> by lazy {
        AREE.map { area ->
            if (area !== Voce) area else AreaVoce { servizi ->
                Attrezzi(
                    router = serverDellaCasa.router,
                    cifra = object : Cifra {
                        override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                        override fun apri(chiuso: String) = chiuso.removePrefix("chiusa:").reversed()
                    },
                    orecchio = orecchioDellaCasa, parlante = ParlanteFinto(), tornaLaRete = emptyFlow(), sveglia = {},
                    davanti = davanti(servizi.contesto.applicationContext as Application),
                    telefono = object : Telefono {
                        override suspend fun copiato(): String? = null
                        override fun apriPagina(indirizzo: String) {}
                        override suspend fun dici(testo: String) {}
                    },
                )
            }
        }
    }

    /** Senza, la domanda inviata cade prima di arrivare nel filo: Robolectric non prepara WorkManager da sé. */
    override fun onCreate() {
        WorkManagerTestInitHelper.initializeTestWorkManager(this)
        super.onCreate()
    }
}

/** Le prove del giro 1 sulla casa vera. Le lancia giro1-*.spec.mjs, che copia questo file fra le prove dell'app. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConLaVoce::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaCasaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi get() = (schermo.activity.application as FiloApp).servizi
    private val barra get() = servizi.allaBarra!!
    private val frase = "Confronta il bilocale di via Zamboni a 650 euro"

    @Before
    fun prepara() {
        shadowOf(schermo.activity.application).grantPermissions(android.Manifest.permission.RECORD_AUDIO)
        servizi.impostazioni.scrivi(CHIAVE, "chiusa:" + ServerDellaVoce.BUONA.reversed())
        serverDellaCasa.sente = { frase }
        schermo.waitUntil("il microfono", 10_000) { schermo.onNodeWithContentDescription("Parla a Filo").isDisplayed() }
    }

    @After
    fun chiudi() {
        schermo.activity.getSharedPreferences("voce", Context.MODE_PRIVATE).edit().clear().commit()
        (schermo.activity.application as FiloApp).ferma()
    }

    private fun aspetta(cosa: String, vero: () -> Boolean) {
        runCatching { schermo.waitUntil(cosa, 10_000, vero) }.onFailure { throw AssertionError("Aspettavo: $cosa. Stato ${barra.stato.value}, barra «${servizi.bozza.contenuto.value.testo}», filo ${nelFilo()}", it) }
    }

    private fun nelFilo() = runBlocking { servizi.filo.flusso(500).first() }

    private fun parla() {
        schermo.onNodeWithContentDescription("Parla a Filo").performClick()
        aspetta("il microfono aperto") { orecchioDellaCasa.aperto }
        orecchioDellaCasa.parla(1.5)
    }

    private fun inviaECercaAscolta() {
        aspetta("il testo nella barra") { servizi.bozza.contenuto.value.testo == frase }
        schermo.onNode(hasSetTextAction()).performTextReplacement(frase.replace("650", "560"))
        schermo.onNodeWithContentDescription("Invia").performClick()
        aspetta("la domanda nel filo") { nelFilo().any { it.cosa is CosaNelFilo.Domanda } }
        val domanda = nelFilo().first { it.cosa is CosaNelFilo.Domanda }.id
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Risposta("Conviene il primo, che costa meno.", finita = true, domanda = domanda), null) }
        aspetta("«Ascolta» sotto la risposta") { runBlocking { servizi.aree.sotto.first() }.values.any { s -> (s.risposte + s.voci).any { it.testo == "Ascolta" } } }
    }

    @Test
    fun `r1 chi ferma la richiesta, corregge una cifra e invia trova «Ascolta» sotto la risposta`() {
        parla()
        orecchioDellaCasa.taci(2.5)
        aspetta("l'attesa") { barra.stato.value is Ascolto.InAttesa }
        schermo.onNodeWithContentDescription("Non mandare").performClick()
        inviaECercaAscolta()
    }

    @Test
    fun `r1 chi ha scelto «Resta da correggere» trova «Ascolta» sotto la risposta`() {
        servizi.impostazioni.scrivi(PARTE_DA_SOLA, false)
        parla()
        orecchioDellaCasa.taci(2.5)
        inviaECercaAscolta()
    }

    /** Giro 2: girare il telefono fa chiudere e riaprire la finestra, e non è uscire da Filo. */
    @Test
    fun `r4 girare il telefono mentre si parla non ferma l'ascolto`() {
        parla()
        aspetta("che ascolti") { (barra.stato.value as? Ascolto.InAscolto)?.registra == true }
        schermo.activityRule.scenario.recreate()
        Thread.sleep(500)
        assertTrue("l'ascolto si è fermato: ${barra.stato.value}, barra «${servizi.bozza.contenuto.value.testo}»", orecchioDellaCasa.aperto)
    }

    private fun tieneAcceso(v: View): Boolean = v.keepScreenOn || v is ViewGroup && (0 until v.childCount).any { tieneAcceso(v.getChildAt(it)) }

    @Test
    fun `r2 mentre si parla lo schermo resta acceso`() {
        parla()
        aspetta("che ascolti") { (barra.stato.value as? Ascolto.InAscolto)?.registra == true }
        schermo.waitForIdle()
        val finestra = schermo.activity.window
        assertTrue(
            "lo schermo si spegne da sé dopo il tempo scelto nel telefono, e l'ascolto finisce a metà frase",
            finestra.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0 || tieneAcceso(finestra.decorView),
        )
    }

    @Test
    @Config(fontScale = 2f)
    fun `r5 col carattere più grande sette righe in attesa si vedono tutte`() {
        // Robolectric non manda a capo da sé: sono le sette righe della frase di prova delle immagini.
        val righe = listOf("Confronta il bilocale di", "via Zamboni a 650 euro", "con quello di via Irnerio", "a 720, spese", "comprese, e dimmi", "quale conviene con", "l'abbonamento del bus").joinToString("\n")
        schermo.runOnUiThread {
            schermo.activity.setContent { AmbienteFilo(remember { Bozza() }) { Barra(remember { Bozza() }, {}, microfono = remember { MicrofonoFinto(Ascolto.InAttesa(righe), .5f) }) } }
        }
        val testo = schermo.onNodeWithText("Confronta", substring = true, useUnmergedTree = true).fetchSemanticsNode()
        val siVede = testo.boundsInRoot.height
        assertTrue("alto ${testo.size.height}, se ne vede $siVede", siVede >= testo.size.height - 1)
    }
}
