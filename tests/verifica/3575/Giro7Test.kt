package red.filo.app.aree.dati

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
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
import red.filo.app.FiloApp
import red.filo.app.aree.condividere.AttivitaCondividi
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo

/** Dopo il riallineamento: gli avvisi dei dati e gli argomenti condivisi di main nella stessa finestra. */
@RunWith(AndroidJUnit4::class)
@Config(application = FiloApp::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro7Test {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val servizi get() = app.servizi
    private val navigazione get() = servizi.navigazione
    private val icona get() = Intent(app, AttivitaPrincipale::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    private val cima get() = navigazione.pila.value.last().schermata

    @After
    fun pulisci() { Cancellazione.esito = null }

    private fun arriva(attivita: Activity, intento: Intent) = InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(attivita, intento)
    private fun siVede(testo: String) = schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty()

    @Test
    fun `ok un avviso toccato con una cosa nella barra apre la schermata, e tornando la cosa c'è ancora`() {
        val link = Allegato.Link("https://esempio.it/affitti", "Affitti")
        ActivityScenario.launch<AttivitaPrincipale>(icona).use { scena ->
            servizi.bozza.allega(link)
            schermo.waitUntil(10_000) { siVede("Affitti") }
            scena.onActivity { arriva(it, AttivitaPrincipale.su(app, SCHERMATA_SALVA)) }
            schermo.waitForIdle()
            assertEquals(SCHERMATA_SALVA, cima)
            assertTrue(siVede("Chi ha il file può leggerlo"))
            scena.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            schermo.waitForIdle()
            assertEquals(listOf(Navigazione.BASE), navigazione.pila.value)
            val com = servizi.bozza.contenuto.value.allegati + servizi.bozza.lasciate.value.flatMap { it.contenuto.allegati }
            assertEquals(listOf(link), com)
        }
    }

    @Test
    fun `ok una condivisione che nomina una schermata dei dati apre la barra e non quella`() {
        val intento = Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, "ciao").putExtra("schermata", SCHERMATA_CANCELLA)
        ActivityScenario.launch<AttivitaCondividi>(intento).use {
            schermo.waitForIdle()
            assertEquals(Navigazione.CASA, cima)
            assertEquals(listOf(Allegato.Testo("ciao")), servizi.bozza.contenuto.value.allegati)
        }
    }

    @Test
    fun `ok la riga con comando e avanzamento si manda via spingendola, e una che informa non si tocca`() {
        var via = 0
        ActivityScenario.launch<AttivitaPrincipale>(icona).use { scena ->
            scena.onActivity { it.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { RigaDiTesto("Bussola", comando = true, quanto = 0.4f, alVia = { via++ }, alTocco = null) } } }
            schermo.waitForIdle()
            schermo.onNodeWithText("Bussola").assertIsDisplayed()
            schermo.onNodeWithText("Bussola").performTouchInput { swipeRight() }
            schermo.waitUntil(5_000) { via == 1 }
        }
    }

    @Test
    fun `ok una foto condivisa sparisce dal telefono con Cancella tutto, e la domanda rientra`() = runBlocking {
        val copia = File(app.cacheDir, "prova/Filo.zip").apply { parentFile!!.mkdirs() }
        val nota = "content://altra.app/nota.txt".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(nota) { "il mio segreto".byteInputStream() }
        fun conIlSegreto() = app.dataDir.walkTopDown().filter { it.isFile && it.readBytes().decodeToString().contains("il mio segreto") }.toList()
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, nota)).use {
            schermo.waitUntil(10_000) { conIlSegreto().isNotEmpty() }
            schermo.waitForIdle()
            servizi.filo.aggiungi(CosaNelFilo.Domanda("cosa dice?", servizi.bozza.contenuto.value.allegati))
        }
        val lavori = servizi.lavoriSuiDati
        lavori.salva(Uri.fromFile(copia))
        lavori.aspetta()
        assertTrue("${lavori.salvataggio.value}", lavori.salvataggio.value is Salvataggio.Fatto)
        servizi.archivio.close()
        Cancellazione.riparti = {}
        lavori.cancellaTutto()
        Cancellazione.completa(app)
        assertTrue("${Cancellazione.esito!!.errori}", Cancellazione.esito!!.intera)
        assertEquals(emptyList<File>(), conIlSegreto())
    }
}
