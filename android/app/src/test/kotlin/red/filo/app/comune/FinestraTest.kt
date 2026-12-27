package red.filo.app.comune

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Bundle
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.ServiziVeri
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

private const val TASTIERA = 330
private const val STATO = 40

/** Un'area con la sua casa e due schermate: è la finestra dell'app a doverle mostrare. */
private object AreaConSchermate : Area {
    override val nome = "finestra"
    private val menu = Menu("Persona Inventata", voci = List(4) { VoceDiMenu("Voce $it") {} }, cosa = CosaTrascinabile("Persona Inventata", Allegato.Testo("Persona Inventata")))

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(Navigazione.CASA) {
            Column {
                Spacer(Modifier.height(210.dp))
                RigaDiTesto("Persona di prova", menu = menu) { servizi.navigazione.apri("scheda", "Persona Inventata") }
            }
        },
        Schermata("scheda") { argomento -> InFondo("Scheda di $argomento") },
        Schermata("foto", finoAiBordi = true) { InFondo("Foto") },
    )

    @androidx.compose.runtime.Composable
    private fun InFondo(testo: String) = Box(Modifier.fillMaxSize(), Alignment.BottomStart) { BasicText(testo) }
}

class ConAree : FiloApp() {
    override val elenco = listOf<Area>(AreaConSchermate)
}

/** La finestra dell'app e le schermate delle aree, insieme: qui passa ogni pezzo del telefono che si vede. */
@RunWith(AndroidJUnit4::class)
@Config(application = ConAree::class, qualifiers = "w411dp-h891dp-mdpi")
class FinestraTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val navigazione get() = (schermo.activity.application as FiloApp).servizi.navigazione
    private fun apri(schermata: String, argomento: String? = null) = schermo.runOnUiThread { navigazione.apri(schermata, argomento) }
    private fun siVede(testo: String) = schermo.onNodeWithText(testo).assertIsDisplayed()
    private fun nonSiVede(testo: String) = schermo.onNodeWithText(testo).assertDoesNotExist()
    private fun indietro() = schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }

    private fun tastoCasa() {
        val casa = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        schermo.runOnUiThread { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, casa) }
        schermo.waitForIdle()
    }

    /** Ciò che un telefono dice a ogni vista che lo chiede. Robolectric non lo ricorda: si ridà a chi arriva dopo. */
    private fun tastieraAperta() {
        schermo.runOnUiThread {
            ViewCompat.dispatchApplyWindowInsets(
                schermo.activity.window.decorView,
                WindowInsetsCompat.Builder().setInsets(Type.statusBars(), Insets.of(0, STATO, 0, 0)).setInsets(Type.navigationBars(), Insets.of(0, 0, 0, 24))
                    .setInsets(Type.ime(), Insets.of(0, 0, 0, TASTIERA)).setVisible(Type.ime(), true).build(),
            )
        }
        schermo.waitForIdle()
    }

    private fun dove(testo: String) = schermo.onNodeWithText(testo).fetchSemanticsNode().boundsInRoot
    private val altezza get() = schermo.activity.window.decorView.height.toFloat()

    @Test
    fun `una schermata aperta per nome compare col suo argomento, e indietro la chiude`() {
        siVede("Persona di prova")
        schermo.onNodeWithText("Persona di prova").performClick()
        siVede("Scheda di Persona Inventata")
        nonSiVede("Persona di prova")
        indietro()
        siVede("Persona di prova")
        assertEquals("dalla casa si esce solo se l'utente cambia casa", false, schermo.activity.isFinishing)
    }

    @Test
    fun `il tasto casa riporta alla casa da qualunque schermata`() {
        apri("scheda", "uno")
        apri("foto")
        siVede("Foto")
        tastoCasa()
        siVede("Persona di prova")
        assertEquals(1, navigazione.pila.value.size)
    }

    @Test
    fun `il tocco su una notifica di Filo apre la sua schermata, un'altra app con lo stesso intento no`() {
        val nostro = AttivitaPrincipale.aperturaDi(schermo.activity, "scheda", "risposta")
        val daFuori = Intent(nostro).setClass(schermo.activity, AttivitaPrincipale::class.java)
        for (intento in listOf(daFuori, nostro)) {
            siVede("Persona di prova")
            schermo.runOnUiThread { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(schermo.activity, intento) }
        }
        siVede("Scheda di risposta")
        val chiusa = schermo.activity.packageManager.getActivityInfo(nostro.component!!, 0)
        assertEquals("da fuori non si può chiamare", false, chiusa.exported)
    }

    @Test
    fun `una schermata che non esiste più riporta alla casa`() {
        apri("sparita")
        siVede("Persona di prova")
        assertEquals(1, navigazione.pila.value.size)
    }

    @Test
    fun `chiusa da Android, l'app ritrova ciò che era aperto`() {
        apri("scheda", "ieri")
        siVede("Scheda di ieri")
        // Con l'app se ne va anche la memoria: resta solo ciò che la finestra ha salvato.
        schermo.activity.application.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityDestroyed(activity: Activity) = navigazione.allaBase()
            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {}
            override fun onActivityResumed(activity: Activity) {}
            override fun onActivityPaused(activity: Activity) {}
            override fun onActivityStopped(activity: Activity) {}
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
        })
        schermo.activityRule.scenario.recreate()
        siVede("Scheda di ieri")
        indietro()
        siVede("Persona di prova")
    }

    @Test
    fun `il menu si chiude quando si cambia schermata, e col tasto casa anche in casa`() {
        val vie = listOf<() -> Unit>(::tastoCasa, { apri("scheda", "uno") })
        for (via in vie) {
            schermo.onNodeWithText("Persona di prova").performTouchInput { longClick() }
            siVede("Voce 0")
            via()
            nonSiVede("Voce 0")
        }
    }

    @Test
    fun `il menu sta fra la barra di stato e la tastiera, anche se la cosa premuta è lì sotto`() {
        tastieraAperta()
        schermo.onNodeWithText("Persona di prova").performTouchInput { longClick() }
        tastieraAperta()
        assertTrue("in cima", dove("Persona Inventata").top >= STATO)
        assertTrue("in fondo", dove("Chiedi a Filo").bottom <= altezza - TASTIERA)
    }

    @Test
    fun `una schermata sta fra le barre e sopra la tastiera, se non chiede di arrivare ai bordi`() {
        for ((schermata, argomento, testo, fondo) in listOf(listOf("scheda", "uno", "Scheda di uno", TASTIERA), listOf("foto", null, "Foto", 0))) {
            apri(schermata as String, argomento as String?)
            schermo.waitForIdle()
            tastieraAperta()
            assertEquals(altezza - fondo as Int, dove(testo as String).bottom)
        }
    }

    @Test
    fun `una frase lasciata a metà si ritrova coi suoi allegati, e mandata non torna`() {
        val app = schermo.activity.application
        val link = Allegato.Link("https://esempio.it", "Una pagina")
        val bozza = (app as FiloApp).servizi.bozza
        val salvata = app.getSharedPreferences("bozza", 0)
        fun ritrovata() = ServiziVeri(app, emptyList()).bozza.contenuto.value
        bozza.scrivi("Riassumi que")
        bozza.allega(link)
        schermo.waitUntil(5_000) { salvata.getString("allegati", "")!!.contains("esempio.it") }
        assertEquals(Bozza.Contenuto("Riassumi que", listOf(link)), ritrovata())
        bozza.prendi()
        schermo.waitUntil(5_000) { salvata.getString("testo", null) == "" }
        assertEquals(Bozza.Contenuto(), ritrovata())
    }

    @Test
    fun `allegati che non si leggono più non portano via la frase`() {
        schermo.activity.getSharedPreferences("bozza", 0).edit().putString("testo", "a metà").putString("allegati", "[{\"tipo\":\"sparito\"}]").commit()
        assertEquals("a metà", bozzaRicordata(schermo.activity, CoroutineScope(Dispatchers.Unconfined)).contenuto.value.testo)
    }
}
