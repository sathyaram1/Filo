package red.filo.app.aree.ascolto

import android.app.Application
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.ricerca.FonteFilo
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/**
 * Verifica #3573, giro 3: l'ascolto insieme alla ricerca arrivata da main. Il filo è finto perché la sua schermata non c'è
 * ancora, e senza la ricerca non ne mostra gli eventi. Se il lavoro toglie la riga dai risultati la prova va cambiata: qui la aspetta.
 */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class GiroTreTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val ilFilo = object : Area {
        override val nome = "finta"
        override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
    }
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Application>(), listOf(Casa, Ricerca, Ascolto, ilFilo))

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 15_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun quanti(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().size

    @Test
    fun r1_la_riga_del_giorno_trovata_dalla_ricerca_resta_sul_telefono() {
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        servizi.aree.avvia()
        val casa = servizi.aree.schermate.first { it.nome == Navigazione.CASA }
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, servizi.navigazione::apri, sfondo = null) { casa.contenuto(null) } } }
        val registro = Ascolto.registro(servizi)
        runBlocking {
            registro.aggancia(emptyList())
            registro.arriva(null, 5, true) {
                Arrivata("k", "finta.chat", "Chat Finta", mittente = "Lia Inventata", titolo = "Lia Inventata", testo = "Vieni stasera?", quando = System.currentTimeMillis())
            }
            registro.finito()
        }
        fun titolo() = runBlocking { servizi.ricerca.leggi() }.firstOrNull { it.fonte == FonteFilo.NOME }?.nome
        aspetta("la riga del giorno è fra le voci") { titolo() != null }
        val barra = schermo.onNode(hasSetTextAction())
        barra.performClick()
        barra.performTextInput("notifica")
        val riga = titolo()!!
        aspetta("la riga si vede") { schermo.onNodeWithText(riga).isDisplayed() }
        // «Chiedi a Filo» c'è già una volta: è l'ultima riga dei risultati.
        val prima = quanti("Chiedi a Filo")
        schermo.onNodeWithText(riga).performTouchInput { longClick() }
        schermo.waitForIdle()
        val offerte = listOf("Copia", "Condividi").filter { quanti(it) > 0 } + listOf("Chiedi a Filo").filter { quanti(it) > prima }
        assertEquals("ciò che la riga del giorno non deve offrire", emptyList<String>(), offerte)
    }
}
