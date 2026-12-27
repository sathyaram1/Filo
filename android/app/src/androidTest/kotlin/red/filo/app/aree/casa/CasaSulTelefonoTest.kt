package red.filo.app.aree.casa

import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

/** Ciò che le prove sul computer non sanno: i tempi veri, le app che Android elenca davvero, la striscia dei suoi gesti. */
@RunWith(AndroidJUnit4::class)
class CasaSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi get() = (schermo.activity.application as FiloApp).servizi

    @Test
    fun laCasaSiDisegnaEntroTreDecimiConDuecentoApp() {
        val app = List(200) { appFinta("App inventata $it") }
        val finti = ServiziFinti(schermo.activity.application, app = AppFinte(app))
        val casa = StatoDellaCasa(finti)
        val vista = VistaDellaCasa(app.take(4), tutte = app)
        val tempi = List(7) {
            var disegnata = 0L
            var via = 0L
            schermo.runOnUiThread { schermo.activity.setContent {} }
            schermo.waitForIdle()
            schermo.runOnUiThread {
                via = SystemClock.elapsedRealtime()
                schermo.activity.setContent {
                    Box(Modifier.drawWithContent { drawContent(); if (disegnata == 0L) disegnata = SystemClock.elapsedRealtime() }) {
                        AmbienteFilo(finti.bozza, sfondo = null) { DisegnoCasa(casa, vista, sfondoScuro = true) }
                    }
                }
            }
            schermo.waitUntil(10_000) { disegnata != 0L }
            disegnata - via
        }
        // Il telefono finto divide il processore con altre prove: conta quello di mezzo, non il peggiore.
        val diMezzo = tempi.sorted()[tempi.size / 2]
        // Il tempo sta nel nome perché della corsa in GitHub si leggono solo i nomi delle schermate.
        takeScreenshot().writeToTestStorage("casa-con-200-app-in-$diMezzo-ms-il-peggiore-${tempi.max()}")
        assertTrue("millisecondi: $tempi", diMezzo < 300)
    }

    @Test
    fun leAppDelTelefonoCiSonoELElencoSaleColDito() {
        schermo.waitUntil(20_000) { servizi.app.tutte.value != null }
        val tutte = servizi.app.tutte.value!!
        assertTrue(tutte.map { it.pacchetto }.toString(), tutte.any { it.pacchetto == "com.android.settings" })
        val stato = Casa.stato(servizi)
        schermo.waitUntil(20_000) { stato.quattro.appAdesso().any { it != null } }
        val inCasa = stato.quattro.appAdesso().firstNotNullOf { it }
        schermo.waitUntil(10_000) { schermo.onNodeWithText(inCasa.nome).isDisplayed() }
        takeScreenshot().writeToTestStorage("casa")

        schermo.onRoot().performTouchInput {
            down(Offset(centerX, height * 0.7f))
            repeat(20) { moveBy(Offset(0f, -height * 0.02f), 16) }
            up()
        }
        schermo.waitForIdle()
        assertEquals(Navigazione.TUTTE_LE_APP, servizi.navigazione.pila.value.last().schermata)
        val prima = inOrdine(tutte).app.first()
        schermo.waitUntil(10_000) { schermo.onNodeWithText(prima.nome).isDisplayed() }
        takeScreenshot().writeToTestStorage("tutte-le-app")
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
        assertEquals(Navigazione.CASA, servizi.navigazione.pila.value.last().schermata)
    }

    @Test
    fun colFiloOLElencoApertiLeQuattroAppNonSiVedonoSotto() {
        val filo = object : Area {
            override val nome = "finta"
            override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
        }
        // Con un'app sola, che sta in cima, dove c'erano le quattro l'elenco è vuoto come il filo.
        val finti = ServiziFinti(schermo.activity.application, listOf(filo), app = AppFinte(listOf(appFinta("Abaco"))))
        val casa = StatoDellaCasa(finti)
        val vista = VistaDellaCasa(listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }, NellaRiga("Una frase nella riga"), finti.app.tutte.value)
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(finti.bozza, sfondo = null) { DisegnoCasa(casa, vista, sfondoScuro = true) } } }
        val zona = schermo.onNodeWithText("Una frase nella riga").fetchSemanticsNode().boundsInRoot.let { riga -> Rect(riga.left, riga.top, riga.right, schermo.onNodeWithText("Telefono").fetchSemanticsNode().boundsInRoot.bottom) }
        fun colori(): Set<Color> {
            schermo.waitForIdle()
            val foto = schermo.onRoot().captureToImage().toPixelMap()
            return buildSet { for (x in zona.left.toInt() until zona.right.toInt() step 2) for (y in zona.top.toInt() until zona.bottom.toInt() step 2) add(foto[x, y]) }
        }
        assertTrue("in casa si vedono", colori().size > 1)
        for ((piano, segno) in listOf(Navigazione.FILO to "Il filo di prova", Navigazione.TUTTE_LE_APP to "Abaco")) {
            schermo.runOnUiThread { finti.navigazione.allaBase(); finti.navigazione.apri(piano) }
            schermo.waitUntil(10_000) { schermo.onNodeWithText(segno).isDisplayed() }
            assertEquals("sotto $piano", 1, colori().size)
        }
        takeScreenshot().writeToTestStorage("elenco-sopra-la-casa")
    }

    /** Aspetta che il comando sia finito, e dà ciò che ha stampato. */
    private fun shell(comando: String) = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(comando)
        .let { ParcelFileDescriptor.AutoCloseInputStream(it).bufferedReader().use { r -> r.readText() } }

    @Test
    fun unAppToltaSparisceDallElencoERimessaRicompareDaSola() {
        schermo.waitUntil(20_000) { servizi.app.tutte.value != null }
        fun ciSono() = servizi.app.tutte.value!!.map { it.pacchetto }
        // Una qualunque di quelle che un'immagine di Android porta con sé, e che alle altre prove non servono.
        val sua = ciSono().firstOrNull { it in setOf("com.google.android.deskclock", "com.android.deskclock", "com.google.android.calendar", "com.android.camera2", "com.google.android.contacts") }
        assertTrue("nessuna da togliere fra ${ciSono()}", sua != null)
        try {
            val tolta = shell("pm uninstall -k --user 0 $sua")
            schermo.waitUntil("$sua se ne va: $tolta", 20_000) { sua !in ciSono() }
        } finally {
            shell("cmd package install-existing --user 0 $sua")
        }
        schermo.waitUntil("$sua ricompare", 20_000) { sua in ciSono() }
    }

    @Test
    fun colPermessoLUsoConservatoDaAndroidArrivaAlleQuattroApp() = runBlocking {
        val filo = schermo.activity.packageName
        val impostazioni = "com.android.settings"
        val uso = Casa.stato(servizi).uso
        val tutte = servizi.app.tutte.filterNotNull().first()
        suspend fun lette() = uso.righe(0).filter { it.pacchetto == impostazioni && !it.daFilo }
        try {
            shell("appops set $filo GET_USAGE_STATS allow")
            assertEquals(StatoPermesso.DATO, servizi.permessi.stato(Permesso.USO_DELLE_APP))
            uso.aggiorna(tutte)
            val prima = lette().size
            // Aperta da fuori: se passasse da Filo si conterebbe anche senza il permesso.
            shell("am start -W -a android.settings.SETTINGS")
            withTimeout(20.seconds) { while (lette().size == prima) { delay(500); uso.aggiorna(tutte) } }
        } finally {
            shell("am force-stop $impostazioni")
            shell("appops set $filo GET_USAGE_STATS default")
        }
        assertEquals("tolto il permesso non si usa più", 0, lette().size)
    }

    @Test
    fun laBarraStaSopraLaStrisciaDeiGestiDiAndroid() {
        val finestra = schermo.activity.window.decorView
        val striscia = ViewCompat.getRootWindowInsets(finestra)!!.getInsets(Type.mandatorySystemGestures()).bottom
        val barra = schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInWindow
        assertTrue("barra ${barra.bottom}, finestra ${finestra.height}, striscia $striscia", barra.bottom <= finestra.height - striscia)
    }
}
