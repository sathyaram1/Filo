package red.filo.app.comune

import android.Manifest
import android.app.Application
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Cosa Filo dichiara ad Android, e che niente si accenda o si chieda da solo. */
@RunWith(AndroidJUnit4::class)
class ManifestoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val componenti = ComponentiAndroid(app)
    private val permessi = PermessiAndroid(app, componenti)
    private val gestore = app.packageManager

    private val intenti = mapOf(
        Componente.CASA to Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),
        Componente.CONDIVIDI to Intent(Intent.ACTION_SEND).setType("image/png"),
        Componente.TESTO_SELEZIONATO to Intent(Intent.ACTION_PROCESS_TEXT).setType("text/plain"),
        Componente.ASSISTENTE to Intent(Intent.ACTION_ASSIST),
        Componente.LINK to Intent(Intent.ACTION_VIEW, Uri.parse("https://esempio.it")).addCategory(Intent.CATEGORY_BROWSABLE),
        Componente.ASCOLTO to Intent("android.service.notification.NotificationListenerService"),
    )

    private fun siVede(componente: Componente): Boolean {
        val intento = intenti.getValue(componente).setPackage(app.packageName)
        return (if (componente == Componente.ASCOLTO) gestore.queryIntentServices(intento, 0) else gestore.queryIntentActivities(intento, 0)).isNotEmpty()
    }

    @Test
    fun `ogni componente è nel manifesto, nasce spento, e si accende e si rispegne da solo`() {
        val filtri = PackageManager.MATCH_DISABLED_COMPONENTS
        val info = gestore.getPackageInfo(app.packageName, PackageManager.GET_ACTIVITIES or PackageManager.GET_SERVICES or filtri)
        val dichiarati = info.activities!!.map { it.name to it.enabled } + info.services!!.map { it.name to it.enabled }
        for (componente in Componente.entries) {
            assertTrue("$componente", "red.filo.app.${componente.classe}" to false in dichiarati)
            assertFalse("$componente", componenti.acceso(componente) || siVede(componente))
            componenti.accendi(componente)
            assertTrue("$componente acceso", componenti.acceso(componente) && siVede(componente))
            assertEquals("gli altri restano spenti", listOf(componente), Componente.entries.filter(componenti::acceso))
            componenti.spegni(componente)
            assertFalse("$componente rispento", siVede(componente))
        }
    }

    @Test
    fun `i permessi di tutte le aree sono dichiarati`() {
        val chiesti = gestore.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions!!.toSet()
        val servono = listOf(
            Manifest.permission.INTERNET, Manifest.permission.READ_CONTACTS, Manifest.permission.READ_CALENDAR, Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO,
            Manifest.permission.POST_NOTIFICATIONS, Manifest.permission.PACKAGE_USAGE_STATS, Manifest.permission.ACCESS_NOTIFICATION_POLICY, Manifest.permission.REQUEST_INSTALL_PACKAGES,
        )
        assertEquals(emptyList<String>(), servono - chiesti)
        // Chiederebbero di vedere lo schermo intero o di chiamare da soli: fuori dal disegno (punti 6.3 e 6.22).
        assertFalse(chiesti.any { it == Manifest.permission.CALL_PHONE || it == Manifest.permission.SYSTEM_ALERT_WINDOW })
    }

    @Test
    fun `i dati non vanno nel backup di Google`() = assertEquals(0, app.applicationInfo.flags and ApplicationInfo.FLAG_ALLOW_BACKUP)

    @Test
    fun `all'avvio non si chiede niente`() {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena ->
            scena.onActivity { attivita ->
                assertNull(shadowOf(attivita).lastRequestedPermission)
                assertNull(shadowOf(attivita).nextStartedActivityForResult)
                assertNull(shadowOf(app).nextStartedActivity)
            }
        }
        assertEquals(emptyList<Permesso>(), Permesso.entries.filter { permessi.stato(it) == StatoPermesso.NEGATO })
        assertEquals(emptyList<Componente>(), Componente.entries.filter(componenti::acceso))
    }

    @Test
    fun `senza una finestra aperta non si può chiedere, e resta da chiedere`() = runBlocking {
        assertEquals(StatoPermesso.MAI_CHIESTO, permessi.chiedi(Permesso.PERSONE))
    }

    @Test
    fun `un permesso concesso nelle impostazioni si vede subito`() {
        shadowOf(app).grantPermissions(Manifest.permission.READ_CONTACTS)
        assertEquals(StatoPermesso.DATO, permessi.stato(Permesso.PERSONE))
        shadowOf(app).denyPermissions(Manifest.permission.READ_CONTACTS)
        assertEquals(StatoPermesso.MAI_CHIESTO, permessi.stato(Permesso.PERSONE))
    }

    @Test
    fun `chi rifiuta le notifiche ritrova l'ascolto spento, e il permesso risulta negato`() {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena ->
            scena.onActivity { attivita ->
                val veri = (app as ConServizi).servizi.permessi
                val esito = CoroutineScope(Dispatchers.Main.immediate).async(start = CoroutineStart.UNDISPATCHED) { veri.chiedi(Permesso.NOTIFICHE) }
                assertTrue("deve essere acceso per comparire nell'elenco di Android", componenti.acceso(Componente.ASCOLTO))
                val pagina = shadowOf(attivita).nextStartedActivityForResult
                assertEquals(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS, pagina.intent.action)
                shadowOf(attivita).receiveResult(pagina.intent, 0, null)
                assertTrue(esito.isCompleted)
            }
        }
        assertEquals(StatoPermesso.NEGATO, permessi.stato(Permesso.NOTIFICHE))
        assertFalse(componenti.acceso(Componente.ASCOLTO))
    }
}
