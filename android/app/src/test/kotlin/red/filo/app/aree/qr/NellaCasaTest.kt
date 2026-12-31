package red.filo.app.aree.qr

import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.casa.Casa
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.ServiziFinti

/** I codici nella riga vera della casa, sotto il dito. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class NellaCasaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private lateinit var servizi: ServiziFinti
    private val codici get() = Qr.di(servizi).codici

    @Before
    fun apri() {
        schermo.activity.application.conIDomini().leAppDiTutti()
        servizi = ServiziFinti(schermo.activity, listOf(Casa, Qr)).conIQrAccesi()
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        servizi.aree.avvia()
        val casa = Casa.schermate(servizi).single()
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
    }

    @After
    fun spegni() = servizi.spegni()

    private fun aspetta(testo: String) = schermo.waitUntil(testo, 5_000) { schermo.onNodeWithText(testo).isDisplayed() }

    /** Come la fotocamera, che riguarda appena la riga di prima è andata: esce dallo schermo un attimo prima che il suo codice sia tolto. */
    private fun inquadra(testo: String) = schermo.waitUntil("$testo inquadrato", 5_000) { runBlocking { codici.arrivano(listOf(testo), Da.FOTOCAMERA) } }

    @Test
    fun `mandare via un codice non è un no ai codici, il terzo si vede ancora`() {
        for (sito in listOf("menu.it", "biglietti.it")) {
            inquadra("https://$sito")
            aspetta("Apri $sito")
            schermo.onNodeWithText("Apri $sito").performTouchInput { swipeRight() }
            schermo.waitUntil("$sito se ne va", 5_000) { !schermo.onNodeWithText("Apri $sito").isDisplayed() }
        }
        inquadra("https://orari.it")
        aspetta("Apri orari.it")
    }

    @Test
    fun `il codice di una foto condivisa sta sopra la barra, anche subito dopo averne inquadrato un altro`() {
        inquadra("https://menu.it")
        aspetta("Apri menu.it")
        val foto = Allegato.Immagine("content://foto/1", "image/jpeg")
        servizi.bozza.allega(foto)
        runBlocking { codici.arrivano(listOf("https://biglietti.it"), Da.FOTO, foto.chi) }
        aspetta("Apri biglietti.it")
        val riga = schermo.onNodeWithText("Apri biglietti.it").fetchSemanticsNode().boundsInRoot
        assertTrue("sopra la barra", riga.bottom <= schermo.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInRoot.top)

        // Chi da lì spegne deve vederlo, e poter tornare indietro, con la foto ancora nella barra.
        schermo.onNodeWithText("Apri biglietti.it").performTouchInput { longClick() }
        schermo.onNodeWithText("Non guardare più i QR").performClick()
        aspetta("Non guardo più i QR nelle schermate · Rimetti")
    }

    @Test
    fun `dopo «Non guardare più i QR» non c'è modo di zittirli per sempre, e riaccesi il primo codice si vede subito`() {
        inquadra("https://menu.it")
        aspetta("Apri menu.it")
        schermo.onNodeWithText("Apri menu.it").performTouchInput { longClick() }
        schermo.onNodeWithText("Non guardare più i QR").performClick()
        val riga = "Non guardo più i QR che inquadri · Rimetti"
        aspetta(riga)
        schermo.onNodeWithText(riga).performTouchInput { longClick() }
        schermo.onNodeWithText("Si riaccende anche dalla pagina di Filo.").assertIsDisplayed()
        schermo.onNodeWithText("Non dirmelo più").assertDoesNotExist()

        // Riaccesi dalla pagina di Filo, non da «Rimetti»: la riga che diceva il contrario non resta davanti.
        Qr.scrivi(servizi, Qr.INQUADRATI, true)
        inquadra("https://biglietti.it")
        aspetta("Apri biglietti.it")
    }
}
