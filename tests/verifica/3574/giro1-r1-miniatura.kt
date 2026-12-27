package red.filo.app.aree.condividere

import android.app.Application
import android.content.ClipData
import android.content.Intent
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Allegato

/** La guida di Android al menu «Condividi» mette negli appunti dell'intento la miniatura da mostrare accanto a un testo, e Chrome lo fa. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConCondividere::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro1CondivisioniTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val nellaBarra get() = (app as FiloApp).servizi.bozza.contenuto.value.allegati

    private fun arriva(riempi: Intent.() -> Unit) {
        val intento = Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").apply(riempi)
        ActivityScenario.launch<AttivitaCondividi>(intento).use { schermo.waitForIdle() }
    }

    @Test
    fun `r1 una pagina condivisa dal browser è il solo link, senza la miniatura`() {
        val miniatura = "content://altra.app/favicon".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(miniatura) { byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10).inputStream() }
        arriva {
            putExtra(Intent.EXTRA_TEXT, "https://esempio.it/affitti").putExtra(Intent.EXTRA_TITLE, "Affitti")
            clipData = ClipData.newRawUri("", miniatura)
        }
        assertEquals(listOf(Allegato.Link("https://esempio.it/affitti", "Affitti")), nellaBarra)
    }

    @Test
    fun `r3 il titolo di una nota condivisa arriva insieme al suo testo`() {
        arriva { putExtra(Intent.EXTRA_SUBJECT, "Spesa per sabato").putExtra(Intent.EXTRA_TEXT, "latte\nuova") }
        assertTrue("$nellaBarra", "latte" in "$nellaBarra" && "Spesa per sabato" in "$nellaBarra")
    }
}
