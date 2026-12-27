package red.filo.app.aree.diventarecasa

import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Looper
import android.os.UserManager
import android.view.View
import android.view.ViewGroup
import android.widget.ListView
import android.widget.TextView
import androidx.compose.ui.platform.ComposeView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi

private class Rottura : IllegalStateException("Persona Inventata, la chiave è 1234")

/** Un'area che si rompe appena qualcuno la tocca: la riserva non deve toccarla. */
private object AreaRotta : Area {
    override val nome = "rotta"
    override fun schermate(servizi: Servizi) = throw Rottura()
    override fun vociDiPagina(servizi: Servizi) = throw Rottura()
    override fun avvia(servizi: Servizi) = throw Rottura()
}

/** Il terzo avvio dopo due rotture: il database è illeggibile e un'area si rompe. */
class AppRotta : FiloApp() {
    override val elenco: List<Area> get() = if (guasta) listOf(AreaRotta) else listOf(DiventareCasa)
    var guasta = true

    override fun attachBaseContext(base: Context) {
        base.getDatabasePath("filo.db").apply { parentFile?.mkdirs() }.writeText("non è un database")
        repeat(2) { Riserva(base).siRompe(Rottura()) }
        super.attachBaseContext(base)
    }
}

/** Il telefono appena acceso: Filo è la casa e il codice non è ancora stato scritto. */
class AppPrimaDelCodice : FiloApp() {
    override val elenco: List<Area> get() = if (guasta) listOf(AreaRotta) else listOf(DiventareCasa)
    var guasta = true

    override fun attachBaseContext(base: Context) {
        shadowOf(base.getSystemService(UserManager::class.java)).setUserUnlocked(false)
        super.attachBaseContext(base)
    }
}

@RunWith(AndroidJUnit4::class)
class RiservaTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private var ora = 1_000_000L

    /** Ogni avvio è un programma nuovo: di quello di prima resta solo il file. */
    private fun avvio() = Riserva(app) { ora }.apply { allAvvio() }
    private fun rotturaDopo(secondi: Long) = avvio().also { ora += secondi * 1000; it.siRompe(Rottura()) }

    @Test
    fun `dopo due chiusure in un minuto il terzo avvio è la riserva, anche dopo ore`() {
        rotturaDopo(1)
        assertFalse(avvio().accesa)
        rotturaDopo(59)
        ora += 8 * 60 * 60_000
        assertTrue(avvio().accesa)
    }

    @Test
    fun `due chiusure lontane, o con un avvio buono in mezzo, non bastano`() {
        rotturaDopo(1)
        rotturaDopo(61)
        assertFalse(avvio().accesa)
        avvio().avvioBuono()
        rotturaDopo(1)
        assertFalse(avvio().accesa)
    }

    @Test
    fun `dopo «Riprova Filo» basta una chiusura per tornare all'elenco, e un avvio buono lo dimentica`() {
        repeat(2) { rotturaDopo(1) }
        avvio().riprova()
        assertFalse(avvio().accesa)
        rotturaDopo(30)
        assertTrue(avvio().accesa)
        avvio().riprova()
        assertNull("finché non regge non si dice che funziona", avvio().guarita())
        avvio().avvioBuono()
        assertNotNull(avvio().guarita())
        rotturaDopo(1)
        assertFalse(avvio().accesa)
    }

    @Test
    fun `un file illeggibile vale zero chiusure`() {
        app.createDeviceProtectedStorageContext().getSharedPreferences("riserva", 0).edit().putString("accesa", "sì").putString("ultima", "ieri").commit()
        assertFalse(avvio().accesa)
    }

    @Test
    fun `il motivo dice dove si è rotto, e niente di ciò che c'era dentro`() {
        rotturaDopo(1)
        val testo = avvio().chiusura()!!.testo
        assertTrue(testo, testo.contains(Rottura::class.java.name) && testo.contains("RiservaTest"))
        assertFalse(testo, testo.contains("Persona") || testo.contains("1234"))
    }

    // ── La finestra, con tutto il resto rotto ────────────────────────────────

    private fun View.viste(): List<View> = listOf(this) + ((this as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { g.getChildAt(it).viste() } } ?: emptyList())
    private fun AttivitaPrincipale.testi() = window.decorView.viste().filterIsInstance<TextView>().associateBy { it.text.toString() }

    private fun installa(nome: String, categoria: String): ComponentName {
        val cosa = ComponentName("prova.$nome", "prova.$nome.Prima")
        shadowOf(app.packageManager).run {
            addActivityIfNotPresent(cosa)
            addIntentFilterForActivity(cosa, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(categoria); addCategory(Intent.CATEGORY_DEFAULT) })
        }
        return cosa
    }

    @Test
    @Config(application = AppRotta::class)
    fun `con database e area rotti c'è l'elenco, le app si aprono e si torna alla casa di prima`() {
        val bussola = installa("bussola", Intent.CATEGORY_LAUNCHER)
        installa("nova", Intent.CATEGORY_HOME)
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena ->
            scena.onActivity { attivita ->
                assertTrue(attivita.testi().keys.containsAll(listOf(ElencoDiRiserva.AVVISO, "Riprova Filo", "Torna alla casa di prima")))
                val elenco = attivita.window.decorView.viste().filterIsInstance<ListView>().single()
                (elenco.parent as ElencoDiRiserva).mostra(ElencoDiRiserva.leggiApp(attivita))
                assertEquals(1, elenco.adapter.count)
                elenco.performItemClick(null, 0, 0)
                assertEquals(bussola, shadowOf(attivita).nextStartedActivity.component)
                attivita.testi().getValue("Torna alla casa di prima").performClick()
                assertTrue(shadowOf(attivita).nextStartedActivity.hasCategory(Intent.CATEGORY_HOME))
            }
        }
    }

    @Test
    @Config(application = AppRotta::class)
    fun `«Riprova Filo» rimette la casa vera`() {
        (app as AppRotta).guasta = false
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena ->
            scena.onActivity { it.testi().getValue("Riprova Filo").performClick() }
            scena.onActivity { assertFalse(ElencoDiRiserva.AVVISO in it.testi()) }
        }
        assertFalse((app as FiloApp).riserva.accesa)
    }

    @Test
    @Config(application = AppPrimaDelCodice::class)
    fun `accesa prima del codice di sblocco resta vuota e non tocca niente, dopo la casa compare da sola`() {
        val acceso = app as AppPrimaDelCodice
        fun AttivitaPrincipale.disegna() = window.decorView.viste().any { it is ComposeView }
        ActivityScenario.launch<AttivitaPrincipale>(Intent(app, AttivitaPrincipale::class.java).addCategory(Intent.CATEGORY_HOME)).use { scena ->
            scena.onActivity { assertFalse(it.disegna()) }
            scena.recreate()
            acceso.guasta = false
            shadowOf(app.getSystemService(UserManager::class.java)).setUserUnlocked(true)
            app.sendBroadcast(Intent(Intent.ACTION_USER_UNLOCKED))
            shadowOf(Looper.getMainLooper()).idle()
            scena.onActivity { assertTrue(it.disegna()) }
        }
    }
}
