package red.filo.app.aree.ricerca

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.app.Application
import android.content.ContentProviderOperation
import android.content.Intent
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.CommonDataKinds.StructuredName
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.RawContacts
import android.provider.Settings
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.ServiziFinti

/** Ciò che sul computer è imitato: l'elenco vero delle app, un'app che si apre davvero davanti, «indietro», la rubrica. */
@RunWith(AndroidJUnit4::class)
class RicercaSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val telefono = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca))
    private val cercatore get() = servizi.aree.risultati as Cercatore

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun accendi(cosaCiDeveEssere: String) {
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent { AmbienteFilo(servizi.bozza) { CasaFinta(cercatore, servizi.bozza) } }
        }
        schermo.waitUntil("«$cosaCiDeveEssere» in tabella", 20_000) { cercatore.cheSiChiama(cosaCiDeveEssere) != null }
    }

    private fun scrivi(testo: String) {
        schermo.onNodeWithContentDescription(SCRIVI_A_FILO).performTextInput(testo)
        schermo.waitUntil("i risultati di «$testo»", 5_000) { cercatore.righe.value.contenuto.testo == testo }
        schermo.waitForIdle()
    }

    private fun aspettaCheSia(stato: Lifecycle.State) = schermo.waitUntil("Filo in $stato", 20_000) { schermo.activityRule.scenario.state == stato }

    @Test
    fun invioApreLAppVeraEIndietroRidàLeLettere() {
        val impostazioni = app.packageManager.run { resolveActivity(Intent(Settings.ACTION_SETTINGS), 0)!!.activityInfo.applicationInfo.loadLabel(this) }.toString()
        accendi(impostazioni)
        scrivi(impostazioni)
        schermo.onNodeWithText("Chiedi a Filo").assertExists()
        takeScreenshot().writeToTestStorage("ricerca")
        schermo.onNodeWithContentDescription(SCRIVI_A_FILO).performImeAction()
        aspettaCheSia(Lifecycle.State.CREATED)
        assertEquals("", servizi.bozza.contenuto.value.testo)
        telefono.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
        aspettaCheSia(Lifecycle.State.RESUMED)
        try {
            schermo.waitUntil("le stesse lettere", 5_000) { servizi.bozza.contenuto.value.testo == impostazioni }
        } catch (e: Throwable) {
            throw AssertionError("TRACCIA mosse=${servizi.navigazione.mosse.value} frase=${FraseAMeta(app).contenuto} ${traccia.joinToString(" | ")}")
        }
    }

    private val traccia = java.util.Collections.synchronizedList(mutableListOf<String>())
    private fun segna(cosa: String) = traccia.add("${android.os.SystemClock.uptimeMillis() % 100_000} $cosa").let {}

    @org.junit.Before
    fun tracciaTutto() {
        kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Unconfined).run {
            kotlinx.coroutines.flow.MutableStateFlow(0)
            servizi.ambito.launch(kotlinx.coroutines.Dispatchers.Unconfined) { servizi.bozza.contenuto.collect { segna("bozza=«${it.testo}» da ${Throwable().stackTrace.filter { s -> "red.filo" in s.className }.drop(2).take(5).joinToString("<") { s -> s.methodName }}") } }
        }
        app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityCreated(a: android.app.Activity, s: android.os.Bundle?) = segna("creata ${a.javaClass.simpleName}")
            override fun onActivityStarted(a: android.app.Activity) = segna("avviata ${a.javaClass.simpleName}")
            override fun onActivityResumed(a: android.app.Activity) = segna("ripresa ${a.javaClass.simpleName}")
            override fun onActivityPaused(a: android.app.Activity) = segna("in pausa ${a.javaClass.simpleName}")
            override fun onActivityStopped(a: android.app.Activity) = segna("ferma ${a.javaClass.simpleName}")
            override fun onActivitySaveInstanceState(a: android.app.Activity, s: android.os.Bundle) {}
            override fun onActivityDestroyed(a: android.app.Activity) = segna("distrutta ${a.javaClass.simpleName}")
        })
    }

    @Test
    fun unaPersonaDellaRubricaSiTrovaAncheSbagliandoAScrivere() {
        telefono.adoptShellPermissionIdentity(Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS)
        try {
            fun dato(tipo: String) = ContentProviderOperation.newInsert(Data.CONTENT_URI).withValueBackReference(Data.RAW_CONTACT_ID, 0).withValue(Data.MIMETYPE, tipo)
            app.contentResolver.applyBatch(
                ContactsContract.AUTHORITY,
                arrayListOf(
                    ContentProviderOperation.newInsert(RawContacts.CONTENT_URI).withValue(RawContacts.ACCOUNT_TYPE, null).withValue(RawContacts.ACCOUNT_NAME, null).build(),
                    dato(StructuredName.CONTENT_ITEM_TYPE).withValue(StructuredName.DISPLAY_NAME, "Giulia Bruni").build(),
                    dato(Phone.CONTENT_ITEM_TYPE).withValue(Phone.NUMBER, "3331112223").build(),
                ),
            )
            servizi.permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
            accendi("Giulia Bruni")
            scrivi("giulai brnui")
            schermo.onNodeWithText("Giulia Bruni").assertIsSelected()
        } finally {
            app.contentResolver.delete(RawContacts.CONTENT_URI, "${RawContacts.DISPLAY_NAME_PRIMARY} = ?", arrayOf("Giulia Bruni"))
            telefono.dropShellPermissionIdentity()
        }
    }
}
