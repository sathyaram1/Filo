package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.FiloApp

/** L'app con tutte le aree vere: la riga «Chiedi a Filo» della ricerca davanti a una cosa che non si può usare. */
@RunWith(AndroidJUnit4::class)
@Config(application = FiloApp::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro4ChiediAVuotoTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi

    @Test
    fun `r1 con solo una cosa che non si usa, Chiedi a Filo non si offre a vuoto`() {
        val video = "content://altra.app/gita.mp4".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(video) { "\u0000\u0000\u0000\u0018ftypisom".byteInputStream() }
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, video)).use {
            schermo.waitUntil(10_000) { servizi.bozza.contenuto.value.allegati.let { a -> a.isNotEmpty() && a.none(servizi.bozza::siUsa) } }
            schermo.waitForIdle()
            val riga = schermo.onNodeWithText("Chiedi a Filo")
            if (!riga.isDisplayed()) return@use
            riga.performClick()
            schermo.waitForIdle()
            assertTrue("il tocco non fa niente: niente nel filo, e la riga è ancora lì", runBlocking { servizi.filo.flusso().first() }.isNotEmpty())
        }
        assertFalse(servizi.bozza.contenuto.value.testo.isNotBlank())
    }
}
