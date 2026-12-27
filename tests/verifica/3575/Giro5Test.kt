package red.filo.app.aree.dati

import android.app.Activity
import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowActivityManager
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.diventarecasa.DiventareCasa
import red.filo.app.aree.diventarecasa.ElencoDiRiserva
import red.filo.app.aree.diventarecasa.Riserva
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione

/** L'app con le due aree che si sono incontrate: i dati, e la casa di riserva con la pagina di Filo. */
open class DueAree : FiloApp() {
    override val elenco: List<Area> get() = listOf(DiventareCasa, Dati)
}

/** La partenza dopo il sì a «Cancella tutto». */
open class AppCheCancella : DueAree() {
    open fun prima(base: Context) {}

    override fun attachBaseContext(base: Context) {
        prima(base)
        base.getSharedPreferences("ciao", 0).edit().putString("a", "b").commit()
        File(base.dataDir, "cancella-tutto").writeText("{}")
        // Sul telefono è un processo nuovo: le preferenze lette prima non sono più in memoria.
        Class.forName("android.app.ContextImpl").getDeclaredField("sSharedPrefsCache").apply { isAccessible = true }.set(null, null)
        super.attachBaseContext(base)
    }
}

/** Mesi fa Filo si era bloccato due volte di fila: la riserva l'aveva già contato, e da allora funziona. */
class AppCheCancellaDopoDueBlocchi : AppCheCancella() {
    override fun prima(base: Context) {
        val uscite = shadowOf(base.getSystemService(ActivityManager::class.java))
        for (quando in listOf(1_790_000_000_000, 1_790_000_030_000)) {
            uscite.addApplicationExitInfo(
                ShadowActivityManager.ApplicationExitInfoBuilder.newBuilder().setReason(ApplicationExitInfo.REASON_ANR).setTimestamp(quando).build(),
            )
        }
        Riserva(base).run { allAvvio(); riprova(); avvioBuono(); dimenticaChiusura() }
        check(Riserva(base).run { allAvvio(); !accesa && chiusura() == null }) { "prima di cancellare tutto è a posto" }
    }
}

class AppNellaRiserva : DueAree() {
    override fun attachBaseContext(base: Context) {
        repeat(2) { Riserva(base).siRompe(IllegalStateException()) }
        super.attachBaseContext(base)
    }
}

/** L'incontro con la casa di riserva di main. La lancia giro5-r1-incontro-con-la-riserva.spec.mjs. */
@RunWith(AndroidJUnit4::class)
@Config(application = DueAree::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro5Test {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>() as FiloApp
    private val navigazione get() = app.servizi.navigazione
    private val casa get() = Intent(app, AttivitaPrincipale::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    private val icona get() = Intent(app, AttivitaPrincipale::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)

    @After
    fun pulisci() { Cancellazione.esito = null }

    private fun arriva(attivita: Activity, intento: Intent) = InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(attivita, intento)

    @Test
    @Config(application = AppCheCancella::class)
    fun `ok cancellato tutto, dall'icona si vede la schermata finale`() {
        assertNull(app.getSharedPreferences("ciao", 0).getString("a", null))
        ActivityScenario.launch<AttivitaPrincipale>(icona).use { schermo.onNodeWithText("Filo è vuoto").assertIsDisplayed() }
    }

    @Test
    @Config(application = AppCheCancella::class)
    fun `r1 cancellato tutto, se è Android a riaprire Filo come casa si vede la schermata finale`() {
        assertTrue("la cancellazione è avvenuta", Cancellazione.esito!!.intera)
        ActivityScenario.launch<AttivitaPrincipale>(casa).use { schermo.onNodeWithText("Filo è vuoto").assertIsDisplayed() }
    }

    @Test
    @Config(application = AppCheCancellaDopoDueBlocchi::class)
    fun `r2 dopo Cancella tutto i blocchi di mesi prima non accendono la casa di riserva`() {
        assertTrue("la cancellazione è avvenuta", Cancellazione.esito!!.intera)
        assertFalse("casa di riserva accesa", app.riserva.accesa)
    }

    @Test
    @Config(application = AppCheCancellaDopoDueBlocchi::class)
    fun `r2 dopo Cancella tutto il blocco già tolto non ricompare nella pagina di Filo`() {
        assertNull(app.riserva.chiusura()?.testo)
    }

    @Test
    @Config(application = AppNellaRiserva::class)
    fun `ok nella riserva un avviso toccato non apre niente, e l'elenco resta`() {
        for (primo in listOf(icona, AttivitaPrincipale.su(app, SCHERMATA_SALVA))) {
            ActivityScenario.launch<AttivitaPrincipale>(primo).use { scena ->
                scena.onActivity {
                    arriva(it, AttivitaPrincipale.su(app, SCHERMATA_SALVA))
                    arriva(it, casa)
                    val radice = it.window.decorView
                    val testi = ArrayList<android.view.View>().also { trovati -> radice.findViewsWithText(trovati, ElencoDiRiserva.AVVISO, android.view.View.FIND_VIEWS_WITH_TEXT) }
                    assertEquals(1, testi.size)
                }
                scena.recreate()
            }
        }
        assertTrue(app.riserva.accesa)
    }

    @Test
    fun `ok un avviso apre la sua schermata, da chiusa e da aperta, e il tasto casa riporta in casa`() {
        ActivityScenario.launch<AttivitaPrincipale>(AttivitaPrincipale.su(app, SCHERMATA_SALVA)).use { scena ->
            schermo.waitForIdle()
            assertEquals(SCHERMATA_SALVA, navigazione.pila.value.last().schermata)
            scena.onActivity { arriva(it, casa) }
            schermo.waitForIdle()
            assertEquals(listOf(Navigazione.BASE), navigazione.pila.value)
            scena.onActivity { arriva(it, AttivitaPrincipale.su(app, SCHERMATA_RIMETTI)) }
            schermo.waitForIdle()
            assertEquals(SCHERMATA_RIMETTI, navigazione.pila.value.last().schermata)
        }
        navigazione.apri(SCHERMATA_SALVA)
        ActivityScenario.launch<AttivitaPrincipale>(casa).use {
            schermo.waitForIdle()
            assertEquals("riaperta col tasto casa", listOf(Navigazione.BASE), navigazione.pila.value)
        }
    }

    @Test
    fun `ok le tre voci stanno nella pagina di Filo e aprono la loro schermata`() {
        ActivityScenario.launch<AttivitaPrincipale>(icona).use {
            for ((voce, schermata) in listOf("Salva i dati in un file" to SCHERMATA_SALVA, "Cancella tutto" to SCHERMATA_CANCELLA, "Rimetti i dati da un file" to SCHERMATA_RIMETTI)) {
                navigazione.allaBase()
                navigazione.apri(Navigazione.PAGINA_DI_FILO)
                schermo.waitForIdle()
                assertEquals(1, schermo.onAllNodesWithText("Se disinstalli Filo, i dati spariscono", substring = true).fetchSemanticsNodes().size)
                schermo.onNodeWithText(voce).performScrollTo().performClick()
                schermo.waitUntil(5_000) { navigazione.pila.value.last().schermata == schermata }
            }
        }
    }
}
