package red.filo.app.aree.file

import android.app.Application
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.media.MediaScannerConnection
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Log
import androidx.activity.compose.setContent
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File as FileDelDisco
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.ServiziFinti

/** Ciò che sul computer è imitato: l'elenco vero dei file, un PDF fatto da Android e salvato da un altro, il suo nome su disco. */
@RunWith(AndroidJUnit4::class)
class FileSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val telefono = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca, File))
    private val scaricati = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
    private val documento = FileDelDisco(scaricati, "documento(3)-prova.pdf")
    private val rinominato = FileDelDisco(scaricati, "Spese-prova.pdf")

    /** Lo fa la shell: per Android è un'altra app, e il file è suo. */
    private fun esegui(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(telefono.executeShellCommand(comando)).use { it.readBytes() }

    @Before
    fun accessoATuttiIFile() {
        esegui("appops set ${app.packageName} MANAGE_EXTERNAL_STORAGE allow")
        schermo.waitUntil("l'accesso ai file", 10_000) { Environment.isExternalStorageManager() }
    }

    @After
    fun pulisci() {
        servizi.ambito.cancel()
        for (f in listOf(documento, rinominato)) esegui("rm -f ${f.path}")
    }

    private fun arrivaUnPdf() {
        val copia = FileDelDisco(app.externalCacheDir, "copia.pdf")
        val pdf = PdfDocument()
        pdf.startPage(PdfDocument.PageInfo.Builder(300, 400, 1).create()).let {
            it.canvas.drawText("Condominio di via Verdi", 20f, 40f, Paint())
            it.canvas.drawText("Consuntivo delle spese, 84 € a testa", 20f, 60f, Paint())
            pdf.finishPage(it)
        }
        copia.outputStream().use(pdf::writeTo)
        pdf.close()
        esegui("cp ${copia.path} ${documento.path}")
        copia.delete()
        assertTrue("la copia in Download non c'è", documento.length() > 0)
        dilloAdAndroid()
    }

    /** Lo fa ogni app che scarica o cancella; la shell no, e l'elenco di Android può restare indietro. */
    private fun dilloAdAndroid() = MediaScannerConnection.scanFile(app, arrayOf(documento.path), arrayOf("application/pdf"), null)

    /** Le schermate di una corsa in GitHub non si scaricano da ogni sessione: perché è rossa lo deve dire il messaggio. */
    private fun aspetta(cosa: String, millisecondi: Long, vero: () -> Boolean) = try {
        schermo.waitUntil(cosa, millisecondi) { vero() }
    } catch (e: ComposeTimeoutException) {
        val indice = File.trovafile(servizi).indice
        val noti = indice.adessoCe?.tutti.orEmpty().filter { "-prova" in it.nome }.map { "${it.nome} (${it.tipo}, ${it.giorno}, letto ${indice.letto(it)}): «${indice.prime(it)?.testo}»" }
        val suDisco = listOf(documento, rinominato).filter { it.exists() }.map { it.name }
        throw AssertionError("$cosa: non dopo $millisecondi ms. Su disco $suDisco; Filo conosce ${indice.adessoCe?.tutti?.size} file, fra cui $noti", e)
    }

    private fun siLegge(testo: String) = schermo.onAllNodes(hasText(testo)).fetchSemanticsNodes().isNotEmpty()

    @Test
    fun unPdfAppenaArrivatoSiTrovaDalTestoSiRinominaSiAnnullaESparisce() {
        servizi.permessi.stati[Permesso.FOTO_E_FILE] = StatoPermesso.DATO
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.DATO
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza) {
                    val pila by servizi.navigazione.pila.collectAsState()
                    servizi.aree.schermate.first { it.nome == pila.last().schermata }.contenuto(pila.last().argomento)
                }
            }
        }
        val trovafile = File.trovafile(servizi)
        aspetta("l'elenco dei file", 30_000) { trovafile.indice.adessoCe != null }

        val arrivo = SystemClock.elapsedRealtime()
        arrivaUnPdf()
        aspetta("trovato dal testo", 30_000) { trovafile.tutti("consuntivo spese").second.file.isNotEmpty() }
        val attesa = SystemClock.elapsedRealtime() - arrivo
        Log.i("FiloProve", "un PDF nuovo si trova dal testo dopo $attesa ms")
        assertTrue("dopo $attesa ms", attesa < 15_000)

        val barra = schermo.onNodeWithContentDescription(SCRIVI_A_FILO)
        barra.performTextInput("consuntivo spese")
        aspetta("la riga", 10_000) { siLegge(documento.name) }
        schermo.waitForIdle()
        takeScreenshot().writeToTestStorage("file")

        schermo.onNodeWithText(documento.name).performTouchInput { longClick() }
        schermo.onNodeWithText("Rinomina").performClick()
        aspetta("il campo", 10_000) { schermo.onAllNodes(hasText("documento(3)-prova")).fetchSemanticsNodes().isNotEmpty() }
        schermo.onNodeWithContentDescription("Nome nuovo").performTextReplacement("Spese-prova")
        schermo.onNodeWithContentDescription("Nome nuovo").performImeAction()
        aspetta("il nome nuovo su disco", 10_000) { rinominato.exists() && !documento.exists() }
        aspetta("l'annulla", 10_000) { siLegge(Trovafile.RINOMINATO) }
        takeScreenshot().writeToTestStorage("file-rinominato")
        schermo.onNodeWithText(Trovafile.RINOMINATO).performClick()
        aspetta("il nome di prima su disco", 10_000) { documento.exists() && !rinominato.exists() }

        esegui("rm ${documento.path}")
        dilloAdAndroid()
        aspetta("sparito dai risultati", 15_000) { !siLegge(documento.name) && !siLegge(rinominato.name) }
    }
}
