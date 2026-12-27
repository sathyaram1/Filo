package red.filo.app.aree

import android.os.Looper
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.filo.IlFilo
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.finti.CasaFinta

private object CasaConRisultati : Area {
    override val nome = "casa_con_risultati"
    override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.CASA) { CasaFinta(servizi.aree.risultati!!, servizi.bozza) })
}

class ConFiloERicerca : FiloApp() {
    override val elenco = listOf(CasaConRisultati, Ricerca, IlFilo)
}

/** La ricerca vera e il filo vero nella stessa finestra: dalla barra a un punto del passato, e ritorno. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConFiloERicerca::class, qualifiers = "w411dp-h891dp-mdpi")
class IlFiloNellaRicercaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val barra get() = schermo.onNode(hasSetTextAction())
    private val scritto get() = servizi.bozza.contenuto.value.testo
    private val posti get() = servizi.navigazione.pila.value.size

    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }

    private fun cercaETocca(parola: String, risultato: String) {
        barra.performClick()
        barra.performTextInput(parola)
        aspetta("il risultato di «$parola»") { siVede(risultato) }
        schermo.onNode(hasText(risultato, substring = true)).performClick()
        aspetta("il filo su «$risultato»") { posti == 2 && siVede(risultato) }
    }

    @Test
    fun `una parola vecchia si trova dalla barra, un'altra anche da dentro il filo, e indietro torna alla casa`() {
        val quando = System.currentTimeMillis() - 3_000 * 60_000L
        runBlocking {
            servizi.archivio.useWriterConnection { c ->
                c.immediateTransaction {
                    for (i in 1..3_000) {
                        val testo = when (i) { 5 -> "il preventivo della caldaia"; 900 -> "i semi per la serra"; else -> "una nota" }
                        servizi.filo.rimetti(Evento(i.toLong(), quando + i * 60_000L, CosaNelFilo.Nota("voce $i, $testo")))
                    }
                }
            }
        }
        cercaETocca("caldaia", "il preventivo della caldaia")
        assertTrue("con intorno ciò che c'era", siVede("voce 4,") && siVede("voce 6,"))
        cercaETocca("serra", "i semi per la serra")
        schermo.waitForIdle()
        assertEquals("aperto, le lettere sono servite", "", scritto)

        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        aspetta("la casa, con le stesse lettere") { posti == 1 && scritto == "serra" }

        runBlocking { servizi.filo.togli(5) }
        barra.performTextClearance()
        barra.performTextInput("caldaia")
        aspetta("i risultati di adesso") { siVede("Chiedi a Filo") && !siVede("la serra") }
        schermo.waitForIdle()
        assertFalse("tolta dal filo non si trova", siVede("il preventivo"))
        assertFalse("e la ricerca non ne tiene una copia", runBlocking { servizi.ricerca.leggi() }.any { "voce" in "$it" })
    }
}
