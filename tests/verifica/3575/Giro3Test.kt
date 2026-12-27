package red.filo.app.aree.dati

import android.net.Uri
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo

/** I rilievi del giro 3. La lancia giro3-r1-copia-e-ricerca.spec.mjs, che la mette fra le prove dell'app e poi la toglie. */
@RunWith(AndroidJUnit4::class)
@Config(qualifiers = "w411dp-h891dp-mdpi")
class Giro3Test {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val servizi get() = (schermo.activity.application as FiloApp).servizi
    private val lavori get() = servizi.lavoriSuiDati

    @Test
    fun `r1 una copia detta riletta si rimette anche con una riga del filo storta`() = runBlocking {
        val copia = File(File(schermo.activity.cacheDir, "prova").apply { mkdirs() }, "Filo.zip")
        servizi.archivio.notifiche().aggiungi(
            RigaNotifica(chiave = "k", pacchetto = "it.chat", canale = null, conversazione = null, mittente = null, titolo = "Anna", testo = "ci sei?", coperta = false, quando = 1_790_000_000_000),
        )
        servizi.filo.aggiungi(CosaNelFilo.Domanda("guarda", listOf(Allegato.Testo("tagliato a metà \uD83D"))))
        lavori.salva(Uri.fromFile(copia)); lavori.aspetta()
        assertTrue("il salvataggio dice che è riuscito", lavori.salvataggio.value is Salvataggio.Fatto)
        lavori.leggi(Uri.fromFile(copia)); lavori.aspetta()
        val letta = lavori.rimessa.value
        assertTrue("la copia appena salvata: ${(letta as? Rimessa.Rifiutata)?.frase}", letta is Rimessa.DaConfermare)
    }

    @Test
    fun `r2 le parole di tutti i giorni trovano Cancella tutto`() {
        for (scritto in listOf("elimina i dati", "elimina tutto", "reset", "resetta filo")) {
            servizi.bozza.scrivi("")
            schermo.waitForIdle()
            servizi.bozza.scrivi(scritto)
            val trovato = runCatching { schermo.waitUntil(4_000) { schermo.onAllNodesWithText("Cancella tutto").fetchSemanticsNodes().isNotEmpty() } }.isSuccess
            println("GIRO3 cerca «$scritto»: $trovato")
            assertTrue("«$scritto» non trova Cancella tutto", trovato)
        }
    }
}
