package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.chi

class ConCondividere : FiloApp() {
    override val elenco = listOf<Area>(Condividere)
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConCondividere::class, qualifiers = "w411dp-h891dp-mdpi")
class AttivitaCondividiTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi
    private val nellaBarra get() = servizi.bozza.contenuto.value.allegati

    private fun arriva(azione: String, riempi: Intent.() -> Unit) =
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(azione).apply(riempi))

    private fun file(nome: String, contenuto: String): Uri =
        "content://altra.app/$nome".toUri().also { shadowOf(app.contentResolver).registerInputStreamSupplier(it) { contenuto.byteInputStream() } }

    @Test
    fun `un testo o un link arriva nella barra con la tastiera già sul campo`() {
        val casi = listOf(
            Triple(Intent.ACTION_SEND, Intent.EXTRA_TEXT to "Ci vediamo alle 9 da https://esempio.it, va bene?", Allegato.Testo("Ci vediamo alle 9 da https://esempio.it, va bene?")),
            Triple(Intent.ACTION_SEND, Intent.EXTRA_TEXT to "Una ricetta: https://esempio.it/torta", Allegato.Link("https://esempio.it/torta", "Una ricetta")),
            Triple(Intent.ACTION_PROCESS_TEXT, Intent.EXTRA_PROCESS_TEXT to "scelto qui", Allegato.Testo("scelto qui")),
        )
        for ((azione, extra, atteso) in casi) {
            arriva(azione) { setType("text/plain").putExtra(extra.first, extra.second) }.use {
                schermo.waitForIdle()
                assertEquals(listOf(atteso), nellaBarra)
                schermo.onNode(hasSetTextAction()).assertIsFocused()
                servizi.bozza.togli(atteso)
            }
        }
    }

    @Test
    fun `un gruppo misto entra tutto, e ciò che non si sa leggere lo dice da sé`() {
        val insieme = arrayListOf(file("spesa.txt", "latte"), file("gita.mp4", "\u0000\u0000\u0000\u0018ftypisom"), file("note.md", "# uno"))
        arriva(Intent.ACTION_SEND_MULTIPLE) { setType("*/*").putParcelableArrayListExtra(Intent.EXTRA_STREAM, insieme) }.use {
            schermo.waitUntil(10_000) { nellaBarra.count { (it as? Allegato.File)?.pagine == 1 } == 2 && servizi.bozza.stati.value.size == 1 }
            assertEquals(listOf("spesa.txt", "gita.mp4", "note.md"), nellaBarra.map { (it as Allegato.File).nome })
            schermo.onNodeWithContentDescription("spesa.txt", substring = true).assertIsDisplayed()
            schermo.onNodeWithContentDescription("Il video non lo so leggere", substring = true).assertIsDisplayed()
        }
    }

    @Test
    fun `un'altra app non può far leggere a Filo i file di Filo`() {
        val segreto = File(app.filesDir, "segreto.txt").apply { writeText("la chiave") }
        val tentativi = listOf(Uri.fromFile(segreto), "content://${app.packageName}.argomenti/copie/segreto.txt".toUri(), "content://0@${app.packageName}.argomenti/x".toUri())
        arriva(Intent.ACTION_SEND_MULTIPLE) { setType("text/plain").putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(tentativi)) }.use {
            schermo.waitForIdle()
            assertEquals(3, nellaBarra.size)
            assertTrue(nellaBarra.none { servizi.bozza.siUsa(it) || Condividere.argomentiDi(servizi).copia(it.chi).exists() })
        }
    }

    @Test
    fun `una condivisione vuota o rovinata non chiude Filo`() {
        arriva(Intent.ACTION_SEND) { setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, "non è un indirizzo") }.use {
            schermo.waitForIdle()
            assertTrue(nellaBarra.isNotEmpty() && nellaBarra.none(servizi.bozza::siUsa))
        }
    }
}
