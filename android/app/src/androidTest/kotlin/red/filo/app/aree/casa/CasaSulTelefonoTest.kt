package red.filo.app.aree.casa

import android.os.SystemClock
import android.util.Log
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.AmbienteFilo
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
    fun laBarraStaSopraLaStrisciaDeiGestiDiAndroid() {
        val finestra = schermo.activity.window.decorView
        val striscia = ViewCompat.getRootWindowInsets(finestra)!!.getInsets(Type.mandatorySystemGestures()).bottom
        val barra = schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInWindow
        assertTrue("barra ${barra.bottom}, finestra ${finestra.height}, striscia $striscia", barra.bottom <= finestra.height - striscia)
    }
}
