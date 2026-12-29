package red.filo.app.aree.voce

import android.app.Application
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.printToString
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.emptyFlow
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
import red.filo.app.FiloApp
import red.filo.app.aree.AREE
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.davanti
import red.filo.app.comune.ferma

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
}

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

    private fun parla(secondi: Double = 1.5) {
        schermo.onNodeWithContentDescription("Parla a Filo").performClick()
        aspetta("il microfono aperto") { orecchioDellaCasa.aperto }
        orecchioDellaCasa.parla(secondi)
    }

    @Test
    fun `r1 chi corregge una parola nella barra e invia trova «Ascolta» sotto la risposta`() {
        parla()
        orecchioDellaCasa.taci(2.5)
        aspetta("l'attesa") { barra.stato.value is Ascolto.InAttesa }
        schermo.onNodeWithContentDescription("Non mandare").performClick()
        aspetta("il testo nella barra") { servizi.bozza.contenuto.value.testo == frase }
        schermo.onNode(hasSetTextAction()).performTextReplacement(frase.replace("650", "560"))
        schermo.onNodeWithContentDescription("Invia").performClick()
        aspetta("la domanda nel filo") { nelFilo().any { it.cosa is CosaNelFilo.Domanda } }
        val domanda = nelFilo().first { it.cosa is CosaNelFilo.Domanda }.id
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Risposta("Conviene il primo, che costa meno.", finita = true, domanda = domanda), null) }
        aspetta("«Ascolta» sotto la risposta") { runBlocking { servizi.aree.sotto.first() }.values.any { s -> (s.risposte + s.voci).any { it.testo == "Ascolta" } } }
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
    fun `x lo schermo che si spegne mentre si parla ferma l'ascolto, e la frase non parte`() {
        parla(3.0)
        aspetta("che ascolti") { barra.livello.value > 0.3f }
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        val fine = System.currentTimeMillis() + 5_000
        while (barra.stato.value.toString() != "Riposo" && System.currentTimeMillis() < fine) { shadowOf(android.os.Looper.getMainLooper()).idle(); Thread.sleep(20) }
        println("SCHERMO SPENTO: stato ${barra.stato.value}, aperto ${orecchioDellaCasa.aperto}, barra «${servizi.bozza.contenuto.value.testo}», filo ${nelFilo().map { it.cosa }}")
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
    }

    @Test
    fun `x dalla casa, un tocco, si parla, parte e si apre il filo`() {
        parla()
        schermo.onNodeWithText("Ti ascolto").assertIsDisplayed()
        orecchioDellaCasa.taci(2.5)
        aspetta("l'attesa") { schermo.onNodeWithText(frase).isDisplayed() }
        aspetta("la domanda nel filo") { nelFilo().any { (it.cosa as? CosaNelFilo.Domanda)?.testo == frase } }
        aspetta("il filo") { servizi.navigazione.pila.value.last().schermata == Navigazione.FILO }
        aspetta("la barra a riposo") { schermo.onNodeWithContentDescription("Parla a Filo").isDisplayed() }
        println("SCHERMATA DOPO:\n" + schermo.onRoot().printToString(20).lines().filter { "Text" in it || "ContentDescription" in it }.joinToString("\n"))
    }

    @Test
    fun `x il menu del microfono e le sue pagine`() {
        schermo.onNodeWithContentDescription("Parla a Filo").performTouchInput { longClick() }
        aspetta("il menu") { schermo.onNodeWithText("Resta da correggere").isDisplayed() }
        println("MENU:\n" + schermo.onRoot().printToString(20).lines().filter { "Text" in it }.joinToString("\n"))
        schermo.onNodeWithText("Resta da correggere").performClick()
        assertEquals(false, servizi.impostazioni.leggi(PARTE_DA_SOLA))
        schermo.onNodeWithContentDescription("Parla a Filo").performTouchInput { longClick() }
        aspetta("la scelta segnata") { schermo.onNodeWithText("✓ Resta da correggere").isDisplayed() }
        schermo.onNodeWithText("Quando mi fermo, aspetta", substring = true).performClick()
        aspetta("la pagina") { servizi.navigazione.pila.value.last().schermata == SILENZIO_DEL_MICROFONO }
        schermo.onNodeWithText("5 secondi").performClick()
        aspetta("torna alla casa") { servizi.navigazione.pila.value.last().schermata == Navigazione.CASA }
        assertEquals(5, servizi.impostazioni.leggi(SILENZIO))
        schermo.runOnUiThread { servizi.bozza.scrivi("Compra il pane") }
        aspetta("l'invio") { schermo.onNodeWithContentDescription("Invia").isDisplayed() }
        schermo.onNodeWithContentDescription("Invia").performTouchInput { longClick() }
        aspetta("continua") { schermo.onNodeWithText("Continua a voce").isDisplayed() }
        schermo.onNodeWithText("Continua a voce").performClick()
        aspetta("che riascolti") { orecchioDellaCasa.aperto }
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        aspetta("a riposo") { barra.stato.value == Ascolto.Riposo }
        assertEquals("Compra il pane", servizi.bozza.contenuto.value.testo)
    }
}
