package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.util.LruCache
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowBitmapFactory
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.chi

/** Sul computer le foto non si aprono davvero: questa le copia com'erano, e dice se avevano la posizione. */
private object Giro2Officina : Officina {
    override fun foto(da: File, a: File, limiti: LimitiDelModello) = da.copyTo(a).let { FotoPronta("posizione" in it.readText()) }
    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File) = listOf(foto)
    override fun pagine(pdf: File) = 1
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = Unit
}

private object Giro2Area : Area by Condividere {
    override fun argomenti(servizi: Servizi) = ArgomentiVeri(servizi, Giro2Officina)
}

class Giro2App : FiloApp() {
    override val elenco = listOf<Area>(Giro2Area)
}

@RunWith(AndroidJUnit4::class)
@Config(application = Giro2App::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro2AnteprimaTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi
    private val foto get() = servizi.bozza.contenuto.value.allegati.single() as Allegato.Immagine

    @Before
    fun prepara() {
        // L'altra app: del suo file dà il nome prima del contenuto, come fanno tutte.
        Robolectric.buildContentProvider(AltraApp::class.java).create("altra.app")
        ShadowBitmapFactory.setAllowInvalidImageData(true)
    }

    private fun pronte(): Map<*, *> = Icone::class.java.getDeclaredField("pronte").apply { isAccessible = true }.get(Icone).let { (it as LruCache<*, *>).snapshot() }

    private fun condividi(contenuto: String, mentreSiCopia: () -> Unit = {}, poi: () -> Unit) {
        val via = CountDownLatch(1)
        val uri: Uri = "content://altra.app/mare.jpg".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(uri) { via.await(); contenuto.byteInputStream() }
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("image/gif").putExtra(Intent.EXTRA_STREAM, uri)).use {
            schermo.waitUntil(10_000) { foto.nome == "mare.jpg" }
            mentreSiCopia()
            schermo.waitForIdle()
            Thread.sleep(300)
            via.countDown()
            runBlocking { Condividere.argomentiDi(servizi).finiteLeCopie() }
            assertTrue("la copia c'è", Condividere.argomentiDi(servizi).copia(foto.chi).exists())
            poi()
        }
    }

    private fun siVedeLAnteprima() {
        runCatching { schermo.waitUntil(5_000) { Icona.Immagine(foto.indirizzo) in pronte() } }
        assertTrue("l'anteprima è rimasta il quadratino vuoto", Icona.Immagine(foto.indirizzo) in pronte())
    }

    @Test
    fun `r1 finita la copia si vede l'anteprima di una foto con la posizione`() = condividi("GIF8 posizione") { siVedeLAnteprima() }

    @Test
    fun `r1 finita la copia si vede l'anteprima di una foto senza posizione`() = condividi("GIF8") { siVedeLAnteprima() }

    @Test
    fun `r1 una foto aperta mentre si copia, finita la copia si vede`() = condividi("GIF8", mentreSiCopia = { servizi.argomenti.apri(foto) }) {
        runCatching { schermo.waitUntil(5_000) { schermo.onAllNodesWithContentDescription("Foto").fetchSemanticsNodes().isNotEmpty() } }
        assertEquals(1, schermo.onAllNodesWithContentDescription("Foto").fetchSemanticsNodes().size)
    }
}
