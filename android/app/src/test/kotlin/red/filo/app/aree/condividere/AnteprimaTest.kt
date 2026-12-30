package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import android.util.LruCache
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CountDownLatch
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowBitmapFactory
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.LimitiDelModello

/** Sul computer le foto non si preparano: questa le lascia com'erano, e non avevano la posizione. */
private object SenzaPosizione : Officina {
    override fun foto(da: File, a: File, limiti: LimitiDelModello) = da.copyTo(a).let { FotoPronta(senzaPosizione = false) }
    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File) = listOf(foto)
    override fun pagine(pdf: File) = 1
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = Unit
}

private object CondividereSenzaPosizione : Area by Condividere {
    override fun argomenti(servizi: Servizi) = ArgomentiVeri(servizi, SenzaPosizione)
}

class ConFotoSenzaPosizione : FiloApp() {
    override val elenco = listOf(Casa, Ricerca, CondividereSenzaPosizione, Chiedi.senzaAvvio())
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConFotoSenzaPosizione::class, qualifiers = "w411dp-h891dp-mdpi")
class AnteprimaTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Before
    fun prepara() {
        Robolectric.buildContentProvider(AltraApp::class.java).create("altra.app")
        ShadowBitmapFactory.setAllowInvalidImageData(true)
    }

    @After
    fun chiudi() = (app as FiloApp).ferma()

    /** Le immagini lette finora: quelle disegnate, qui, non si possono guardare. */
    private fun lette() = Icone::class.java.getDeclaredField("pronte").apply { isAccessible = true }.get(Icone).let { (it as LruCache<*, *>).snapshot() }

    /** Quando la copia finisce, di una schermata o di una foto senza posizione non cambia nient'altro che si veda. */
    @Test
    fun `la foto arrivata dopo la barra ha la sua anteprima, anche se non aveva la posizione`() {
        val via = CountDownLatch(1)
        val uri = "content://altra.app/mare.jpg".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(uri) { via.await(); "GIF8".byteInputStream() }
        fun foto() = (app as FiloApp).servizi.bozza.contenuto.value.allegati.single() as Allegato.Immagine
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("image/gif").putExtra(Intent.EXTRA_STREAM, uri)).use {
            schermo.waitUntil(10_000) { foto().nome == "mare.jpg" }
            schermo.waitForIdle()
            // Il primo tentativo di leggerla, che va a vuoto, è in un altro filo: qui ha il tempo di finire.
            Thread.sleep(300)
            via.countDown()
            schermo.waitUntil(10_000) { Icona.Immagine(foto().indirizzo) in lette() }
        }
    }
}
