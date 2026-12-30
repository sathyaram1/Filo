package red.filo.app.comune

import android.Manifest
import android.app.Application
import android.content.ComponentName
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.view.WindowManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale

/** Cosa Filo dichiara ad Android, e che niente si accenda da solo. */
@RunWith(AndroidJUnit4::class)
class ManifestoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val componenti = ComponentiAndroid(app)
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
    fun `Filo è nel menu Condividi per ciò che sa leggere, e non per il resto`() {
        componenti.accendi(Componente.CONDIVIDI)
        fun compare(tipo: String, azione: String) = gestore.queryIntentActivities(Intent(azione).setType(tipo).setPackage(app.packageName), 0).isNotEmpty()
        for (azione in listOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) {
            // «*/*» è un gruppo misto: tre foto e un PDF.
            for (tipo in listOf("text/plain", "text/csv", "image/jpeg", "image/heic", "image/x-adobe-dng", "application/pdf", "image/*", "*/*")) assertTrue("$azione $tipo", compare(tipo, azione))
            for (tipo in listOf("image/tiff", "video/mp4","audio/mpeg", "application/zip", "application/msword")) assertFalse("$azione $tipo", compare(tipo, azione))
        }
    }

    /**
     * L'elenco intero, librerie comprese: un permesso in più nell'edizione del Play Store la fa rifiutare, e ognuno ha la sua
     * giustificazione in android/play/permessi.md. Nessuno dei due elenchi fa vedere lo schermo intero o chiamare da soli.
     */
    @Test
    fun `ogni edizione chiede i suoi permessi, e nessun altro`() {
        val ovunque = listOf(
            Manifest.permission.INTERNET, Manifest.permission.ACCESS_NETWORK_STATE, Manifest.permission.READ_CONTACTS, Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO,
            Manifest.permission.MODIFY_AUDIO_SETTINGS, Manifest.permission.POST_NOTIFICATIONS, Manifest.permission.PACKAGE_USAGE_STATS, Manifest.permission.ACCESS_NOTIFICATION_POLICY,
            Manifest.permission.SET_ALARM, Manifest.permission.REQUEST_DELETE_PACKAGES,
            // Per un sito che la chiede.
            Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION,
            // I lavori in sottofondo di Android, da WorkManager.
            Manifest.permission.WAKE_LOCK, Manifest.permission.RECEIVE_BOOT_COMPLETED, Manifest.permission.FOREGROUND_SERVICE,
        )
        val soloDaFile = listOf(
            Manifest.permission.READ_CALENDAR, Manifest.permission.REQUEST_INSTALL_PACKAGES, Manifest.permission.MANAGE_EXTERNAL_STORAGE, Manifest.permission.READ_MEDIA_IMAGES,
            Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED, Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Manifest.permission.USE_EXACT_ALARM, "android.permission.QUERY_ADVANCED_PROTECTION_MODE",
        )
        val chiesti = gestore.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions!!
            .filterNot { it.startsWith(app.packageName) }.toSortedSet()
        // READ_EXTERNAL_STORAGE vale solo sui telefoni vecchi, e qui può non vedersi: lo guarda tests/unit/android.test.mjs.
        if (!PER_IL_PLAY_STORE) chiesti -= Manifest.permission.READ_EXTERNAL_STORAGE
        assertEquals((if (PER_IL_PLAY_STORE) ovunque else ovunque + soloDaFile).sorted(), chiesti.toList())
    }

    @Test
    fun `i dati non vanno nel backup di Google`() = assertEquals(0, app.applicationInfo.flags and ApplicationInfo.FLAG_ALLOW_BACKUP)

    @Test
    fun `chi apre i link http li può anche caricare, e la tastiera restringe la finestra`() {
        assertTrue(app.applicationInfo.flags and ApplicationInfo.FLAG_USES_CLEARTEXT_TRAFFIC != 0)
        val finestra = gestore.getActivityInfo(ComponentName(app, AttivitaPrincipale::class.java), 0)
        assertEquals(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE, finestra.softInputMode and WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST)
    }
}
