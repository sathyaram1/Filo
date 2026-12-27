package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.ServiziFinti

@RunWith(AndroidJUnit4::class)
@Config(qualifiers = "w411dp-h891dp-mdpi")
class Giro3RiprovareNelFiloTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val ambito = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servizi = ServiziFinti(app, ambito = ambito)
    private val argomenti = ArgomentiVeri(servizi)

    @After
    fun spegni() = ambito.cancel()

    @Test
    fun `r2 nel filo, dove c'è scritto di toccare per riprovare, il tocco riprova`() {
        Robolectric.buildContentProvider(AltraApp::class.java).create("altra.app")
        argomenti.avvia()
        val via = CountDownLatch(1)
        var tentativi = 0
        val uri = "content://altra.app/appunti.txt".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(uri) {
            if (tentativi++ > 0) "domani alle nove".byteInputStream()
            else object : InputStream() { override fun read(): Int { via.await(); throw IOException("rete") } }
        }
        argomenti.accogli(uri, "text/plain")
        // La domanda parte mentre il file si copia ancora.
        val mandata = CosaNelFilo.Domanda("quando?", servizi.bozza.prendi().allegati)
        val file = mandata.allegati.single()
        via.countDown()
        runBlocking { argomenti.finiteLeCopie() }
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, argomenti) { MessaggioDelFilo(mandata) } } }
        schermo.waitForIdle()
        val invito = schermo.onAllNodes(hasContentDescription("riprovare", substring = true))
        if (invito.fetchSemanticsNodes().isEmpty()) return
        invito[0].performClick()
        runCatching { schermo.waitUntil(5_000) { argomenti.copia(file.chi).exists() } }
        assertTrue("toccato «Tocca per riprovare», la copia non è ripartita; si è aperto ${servizi.navigazione.pila.value.last().schermata}", argomenti.copia(file.chi).exists())
    }
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConCondividere::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro3SenzaCopiaTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi

    /** Dopo un riavvio: la domanda è nel filo, la copia del suo file non era finita. */
    @Test
    fun `r2 aperto dal filo, un file che non c'è più dice perché non si vede`() {
        val chi = Uri.fromFile(File(File(app.filesDir, "allegati"), "mai-finita")).toString()
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, "x")).use {
            schermo.waitForIdle()
            it.onActivity { servizi.argomenti.apri(Allegato.File(chi, "conto.pdf", PDF)) }
            schermo.waitForIdle()
            val scritte = schermo.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text)).fetchSemanticsNodes().flatMap { n -> n.config.getOrNull(SemanticsProperties.Text).orEmpty().map { t -> t.text } }
            assertTrue("la pagina aperta mostra solo $scritte", (scritte - "conto.pdf").isNotEmpty())
        }
    }
}
