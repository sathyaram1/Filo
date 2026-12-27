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
import java.time.LocalDate
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.aree.ricerca.FonteChat
import red.filo.app.aree.ricerca.FonteFilo
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.aree.ricerca.TelefonoDiProva
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Verifica #3573 dopo il riallineamento: l'ascolto insieme alla casa e alla ricerca di main. Nomi e testi inventati. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class IncontroTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val ilFilo = object : Area {
        override val nome = "finta"
        override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
    }
    private val servizi = ServiziFinti(app, listOf(Casa, Ricerca, Ascolto, ilFilo))
    private val registro get() = Ascolto.registro(servizi)
    private val cercatore get() = servizi.aree.risultati as Cercatore
    private val ora = System.currentTimeMillis()
    private var chiavi = 0

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 15_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun voci() = runBlocking { servizi.ricerca.leggi() }
    private fun chat() = voci().filter { it.fonte == FonteChat.NOME }.map { it.nome }.toSet()

    private fun accendi() {
        TelefonoDiProva(app).run { installa("Chat Finta", "finta.chat"); installa("Banca Finta", "finta.banca") }
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        servizi.aree.avvia()
        runBlocking { registro.aggancia(emptyList()); registro.finito() }
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza, servizi.navigazione::apri, sfondo = null) { servizi.aree.schermate.first { it.nome == Navigazione.CASA }.contenuto(null) }
            }
        }
    }

    private fun arriva(chi: String, testo: String, pacchetto: String = "finta.chat", nome: String = "Chat Finta") = runBlocking {
        val m = Arrivata.Messaggio(ora + chiavi++ * 1000L, chi, testo)
        registro.arriva(null, 5, true) { Arrivata("k $chi", pacchetto, nome, conversazione = chi, titolo = chi, testo = testo, messaggi = listOf(m), quando = m.quando) }
        registro.finito()
    }

    @Test
    fun r1_la_riga_del_giorno_trovata_dalla_ricerca_resta_sul_telefono() {
        accendi()
        arriva("Lia Inventata", "Vieni stasera?")
        aspetta("la riga del giorno è fra le voci") { voci().any { it.fonte == FonteFilo.NOME } }
        val titolo = voci().first { it.fonte == FonteFilo.NOME }.nome
        val barra = schermo.onNode(hasSetTextAction())
        barra.performClick()
        barra.performTextInput("notifica")
        aspetta("la riga si vede") { schermo.onNodeWithText(titolo).isDisplayed() }
        schermo.onNodeWithText(titolo).performTouchInput { longClick() }
        schermo.waitForIdle()
        val offerte = listOf("Copia", "Condividi", "Chiedi a Filo").filter { schermo.onAllNodesWithText(it).fetchSemanticsNodes().size > (if (it == "Chiedi a Filo") 1 else 0) }
        assertEquals("«$titolo» resta sul telefono", emptyList<String>(), offerte)
    }

    @Test
    fun x1_le_chat_registrate_si_cercano_e_quelle_riservate_o_tolte_no() {
        accendi()
        arriva("Lia Inventata", "Vieni stasera?")
        arriva("Ugo Inventato", "il codice del portone è 4829")
        arriva("Banca Finta", "Hai speso 42 euro", "finta.banca", "Banca Finta")
        aspetta("la chat si trova") { cercatore.cheSiChiama("Lia Inventata") != null }
        assertEquals(setOf("Lia Inventata"), chat())
        assertTrue(voci().none { "4829" in "$it" || "42 euro" in "$it" || "stasera" in "$it" })
        runBlocking { registro.escludi("finta.chat") }
        aspetta("esclusa l'app sparisce anche dalla ricerca") { chat().isEmpty() }
    }

    @Test
    fun x2_dal_filo_si_apre_l_elenco_nella_finestra_vera() {
        val veri = red.filo.app.ServiziVeri(app, listOf(Ascolto))
        val r = Ascolto.registro(veri)
        runBlocking {
            r.aggancia(emptyList())
            val m = Arrivata.Messaggio(ora, "Lia Inventata", "Vieni stasera?")
            r.arriva(null, 5, true) { Arrivata("k", "finta.chat", "Chat Finta", conversazione = "Lia Inventata", titolo = "Lia Inventata", testo = m.testo, messaggi = listOf(m), quando = ora) }
            r.finito()
        }
        val cosa = runBlocking { veri.filo.flusso().first() }.single().cosa
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(veri.bozza, veri.navigazione::apri, sfondo = null) { MessaggioDelFilo(cosa) } } }
        schermo.onNodeWithText("1 notifica", substring = true).performClick()
        schermo.waitForIdle()
        val posto = veri.navigazione.pila.value.last()
        assertEquals(Ascolto.ELENCO to LocalDate.now().toString(), posto.schermata to posto.argomento)
        val elenco = veri.aree.schermate.single { it.nome == Ascolto.ELENCO }
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(veri.bozza, veri.navigazione::apri, sfondo = null) { elenco.contenuto(posto.argomento) } } }
        aspetta("l'elenco") { schermo.onAllNodesWithText("Vieni stasera?", substring = true).fetchSemanticsNodes().isNotEmpty() }
        veri.ambito.cancel()
    }

    @Test
    fun x3_il_permesso_tolto_lo_dice_la_riga_della_casa() {
        accendi()
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.NEGATO
        runBlocking { registro.staccato(); registro.finito() }
        aspetta("la riga della casa") { schermo.onAllNodesWithText("Non vedo più le notifiche · Riattiva").fetchSemanticsNodes().isNotEmpty() }
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        runBlocking { registro.aggancia(emptyList()); registro.finito() }
        aspetta("la riga se ne va") { schermo.onAllNodesWithText("Non vedo più le notifiche · Riattiva").fetchSemanticsNodes().isEmpty() }
    }
}
