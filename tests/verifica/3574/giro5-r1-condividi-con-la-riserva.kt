package red.filo.app.aree.condividere

import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.sqlite.SQLiteDatabase
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CopyOnWriteArrayList
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.aree.diventarecasa.ElencoDiRiserva
import red.filo.app.aree.diventarecasa.Riserva
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.nomeBreve

private object SiRompe : Area {
    override val nome = "rotta"
    override fun schermate(servizi: Servizi) = error("rotta")
    override fun avvia(servizi: Servizi) = error("rotta")
}

/** Il terzo avvio dopo due rotture, con un archivio che questa versione non apre. */
class RiservaConCondividere : FiloApp() {
    var guasta = true
    override val elenco: List<Area> get() = if (guasta) listOf(Condividere, SiRompe) else listOf(Condividere)

    override fun attachBaseContext(base: Context) {
        val archivio = base.getDatabasePath("filo.db").apply { parentFile?.mkdirs() }
        SQLiteDatabase.openOrCreateDatabase(archivio, null).use { it.version = 999 }
        repeat(2) { Riserva(base).apply { allAvvio() }.let { r -> r.javaClass.declaredMethods.first { it.name.startsWith("siRompe") }.apply { isAccessible = true }.invoke(r, IllegalStateException("rotta")) } }
        super.attachBaseContext(base)
    }
}

@RunWith(AndroidJUnit4::class)
@Config(application = RiservaConCondividere::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro5RiservaTest {
    private val app = ApplicationProvider.getApplicationContext<Application>() as RiservaConCondividere
    private val rotture = CopyOnWriteArrayList<Throwable>()
    private var prima: Thread.UncaughtExceptionHandler? = null

    @Before
    fun ascolta() {
        prima = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { _, e -> rotture += e }
        // Sul telefono l'ha acceso il primo avvio riuscito, e resta acceso.
        app.packageManager.setComponentEnabledSetting(ComponentName(app, AttivitaCondividi::class.java), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
    }

    @After
    fun smetti() = Thread.setDefaultUncaughtExceptionHandler(prima)

    private fun View.viste(): List<View> = listOf(this) + ((this as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { g.getChildAt(it).viste() } } ?: emptyList())
    private fun AttivitaCondividi.testi() = window.decorView.viste().filterIsInstance<TextView>().associateBy { it.text.toString() }
    private fun arriva(riempi: Intent.() -> Unit) = ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").apply(riempi))

    private fun aspetta() = repeat(30) { Thread.sleep(100); shadowOf(Looper.getMainLooper()).idle() }

    @Test
    fun `r1 un file condiviso con la riserva accesa non chiude Filo`() {
        assertTrue(app.riserva.accesa)
        val nota = "content://altra.app/nota.txt".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(nota) { "latte, uova".byteInputStream() }
        arriva { putExtra(Intent.EXTRA_STREAM, nota) }.use { finestra ->
            finestra.onActivity { assertTrue(ElencoDiRiserva.AVVISO in it.testi()) }
            aspetta()
            finestra.moveToState(Lifecycle.State.CREATED)
            aspetta()
        }
        assertEquals(emptyList<String>(), rotture.map { it.toString() })
    }

    @Test
    fun `r1 dopo Riprova Filo un testo condiviso con la riserva è nella barra`() {
        // Un guasto passeggero: la riserva è accesa, e il motivo non c'è già più.
        app.getDatabasePath("filo.db").delete()
        app.guasta = false
        arriva { putExtra(Intent.EXTRA_TEXT, "ci vediamo alle nove") }.use { finestra ->
            finestra.onActivity { it.testi().getValue("Riprova Filo").performClick() }
            aspetta()
            finestra.onActivity { assertTrue(ElencoDiRiserva.AVVISO !in it.testi()) }
            assertEquals(listOf(Allegato.Testo("ci vediamo alle nove").nomeBreve), app.servizi.bozza.contenuto.value.allegati.map { it.nomeBreve })
        }
        assertEquals(emptyList<String>(), rotture.map { it.toString() })
    }
}
