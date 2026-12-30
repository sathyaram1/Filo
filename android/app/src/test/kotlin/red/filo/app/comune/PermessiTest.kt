package red.filo.app.comune

import android.Manifest
import android.app.AppOpsManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowEnvironment
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.dichiarazione

/** Chiedere un permesso ad Android, con ogni risposta che l'utente può dare. */
@RunWith(AndroidJUnit4::class)
class PermessiTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val permessi = app.servizi.permessi
    private val componenti = app.servizi.componenti

    /** [accetta]: cosa si risponde a ciò che Filo dichiara prima. Nullo: niente. */
    private fun chiedi(permesso: Permesso, accetta: Boolean? = true, risponde: (AttivitaPrincipale) -> Unit): StatoPermesso {
        lateinit var esito: Deferred<StatoPermesso>
        ActivityScenario.launch(AttivitaPrincipale::class.java).use { scena ->
            scena.onActivity { attivita ->
                esito = CoroutineScope(Dispatchers.Main.immediate).async(start = CoroutineStart.UNDISPATCHED) { permessi.chiedi(permesso) }
                if (accetta != null) permessi.daDire.value?.rispondi?.invoke(accetta)
                risponde(attivita)
                if (accetta != null) assertTrue("chi ha chiesto ha la risposta", esito.isCompleted)
            }
        }
        return runBlocking { withTimeout(10_000) { esito.await() } }
    }

    /** Senza, il Play Store rifiuta Filo; e chi ha detto «Non ora» ad Android non ha ancora detto di no. */
    @Test
    fun `di un permesso delicato Android si sente chiedere solo dopo Accetto`() {
        val delicati = Permesso.entries.filter { it.dichiarazione != null && permessi.esiste(it) }
        assertTrue(delicati.containsAll(listOf(Permesso.PERSONE, Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.FOTOCAMERA, Permesso.MICROFONO, Permesso.POSIZIONE)))
        // Il telefono finto l'uso delle app lo dà a tutti.
        shadowOf(app.getSystemService(AppOpsManager::class.java)).setMode(AppOpsManager.OPSTR_GET_USAGE_STATS, app.applicationInfo.uid, app.packageName, AppOpsManager.MODE_ERRORED)
        for (permesso in delicati) for (risposta in listOf(null, false)) {
            val esito = chiedi(permesso, accetta = risposta) {
                if (risposta == null) assertEquals(permesso.dichiarazione!!.titolo, permessi.daDire.value?.dichiarazione?.titolo)
                assertNull("$permesso", shadowOf(it).lastRequestedPermission)
                assertNull("$permesso", shadowOf(it).nextStartedActivityForResult)
            }
            assertEquals("$permesso", StatoPermesso.MAI_CHIESTO, esito)
            assertNull("la dichiarazione se ne va con la finestra", permessi.daDire.value)
            permesso.componente?.let { assertFalse("$permesso", componenti.acceso(it)) }
        }
    }

    /** La domanda che Android fa da sé, con due tasti. */
    @Suppress("DEPRECATION") // È così che Android consegna la risposta.
    private fun AttivitaPrincipale.rispondi(si: Boolean, vararg attesi: String) {
        val domanda = shadowOf(this).lastRequestedPermission
        assertEquals(attesi.toList(), domanda.requestedPermissions.toList())
        if (si) shadowOf(app).grantPermissions(*attesi)
        onRequestPermissionsResult(domanda.requestCode, domanda.requestedPermissions, IntArray(attesi.size) { if (si) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED })
    }

    /** Una pagina delle impostazioni aperta da Filo, da cui l'utente torna. */
    private fun AttivitaPrincipale.tornaDa(pagina: String, nelMezzo: () -> Unit = {}) {
        val aperta = shadowOf(this).nextStartedActivityForResult
        assertEquals(pagina, aperta.intent.action)
        nelMezzo()
        shadowOf(this).receiveResult(aperta.intent, 0, null)
    }

    private fun chiAscolta(nomi: String) = Settings.Secure.putString(app.contentResolver, "enabled_notification_listeners", nomi)
    private fun accettaLeNotifiche() { chiAscolta(ComponentName(app.packageName, "red.filo.app.${Componente.ASCOLTO.classe}").flattenToString()) }

    /** AndroidX ricorda l'elenco in una variabile che passa alla prova dopo: glielo si fa rileggere vuoto. */
    @After
    fun nessunoAscolta() {
        chiAscolta("")
        permessi.stato(Permesso.NOTIFICHE)
    }

    @Test
    fun `senza una finestra aperta non si può chiedere, e resta da chiedere`() = runBlocking {
        assertEquals(StatoPermesso.MAI_CHIESTO, permessi.chiedi(Permesso.PERSONE))
        assertEquals(StatoPermesso.MAI_CHIESTO, permessi.chiedi(Permesso.CASA))
        assertFalse(componenti.acceso(Componente.CASA))
    }

    @Test
    fun `un permesso concesso nelle impostazioni si vede subito`() {
        shadowOf(app).grantPermissions(Manifest.permission.READ_CONTACTS)
        assertEquals(StatoPermesso.DATO, permessi.stato(Permesso.PERSONE))
        shadowOf(app).denyPermissions(Manifest.permission.READ_CONTACTS)
        assertEquals(StatoPermesso.MAI_CHIESTO, permessi.stato(Permesso.PERSONE))
    }

    @Test
    fun `la domanda di Android, col sì e col no`() {
        val domande = mapOf(
            Permesso.PERSONE to Manifest.permission.READ_CONTACTS,
            Permesso.CALENDARIO to Manifest.permission.READ_CALENDAR,
            Permesso.FOTOCAMERA to Manifest.permission.CAMERA,
            Permesso.MICROFONO to Manifest.permission.RECORD_AUDIO,
        )
        for ((permesso, diAndroid) in domande) {
            assertEquals("$permesso", StatoPermesso.NEGATO, chiedi(permesso) { it.rispondi(false, diAndroid) })
            assertEquals("$permesso", StatoPermesso.NEGATO, permessi.stato(permesso))
            if (permesso.dichiarazione != null) assertEquals("«Non ora» non è il no di Android", StatoPermesso.MAI_CHIESTO, chiedi(permesso, accetta = false) {})
            assertEquals("$permesso", StatoPermesso.DATO, chiedi(permesso) { it.rispondi(true, diAndroid) })
            assertEquals("chi l'ha già non si disturba", StatoPermesso.DATO, chiedi(permesso) { assertNull(shadowOf(it).lastRequestedPermission) })
        }
    }

    @Test
    fun `delle foto se ne possono dare solo alcune, e poi tutte`() {
        val alcune = Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
        val nomi = arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, alcune)
        @Suppress("DEPRECATION")
        fun AttivitaPrincipale.solo(dati: List<String>) {
            val domanda = shadowOf(this).lastRequestedPermission
            shadowOf(app).grantPermissions(*dati.toTypedArray())
            onRequestPermissionsResult(domanda.requestCode, nomi, IntArray(nomi.size) { if (nomi[it] in dati) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED })
        }
        assertEquals(StatoPermesso.NEGATO, chiedi(Permesso.FOTO) { it.rispondi(false, *nomi) })
        assertEquals(StatoPermesso.IN_PARTE, chiedi(Permesso.FOTO) { it.solo(listOf(alcune)) })
        assertEquals("aggiungerne altre non apre le impostazioni", StatoPermesso.IN_PARTE, chiedi(Permesso.FOTO) { it.solo(listOf(alcune)) })
        assertEquals(StatoPermesso.DATO, chiedi(Permesso.FOTO) { it.solo(nomi.toList()) })
    }

    @Test
    fun `chi apre tutti i file apre anche le foto, ma non quelle a cui ha detto no`() {
        ShadowEnvironment.addExternalDir("memoria")
        fun tuttiIFile(aperti: Boolean) = shadowOf(app.getSystemService(AppOpsManager::class.java))
            .setMode("android:manage_external_storage", app.applicationInfo.uid,app.packageName, if (aperti) AppOpsManager.MODE_ALLOWED else AppOpsManager.MODE_ERRORED)
        tuttiIFile(true)
        assertEquals("non si chiede due volte", StatoPermesso.DATO, chiedi(Permesso.FOTO) { assertNull(shadowOf(it).lastRequestedPermission) })
        tuttiIFile(false)
        chiedi(Permesso.FOTO) { it.rispondi(false, Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) }
        tuttiIFile(true)
        assertEquals(StatoPermesso.DATO, permessi.stato(Permesso.FOTO_E_FILE))
        assertEquals(StatoPermesso.NEGATO, permessi.stato(Permesso.FOTO))
    }

    @Test
    fun `dopo due no Android tace, e Filo apre la pagina dell'app`() {
        val persone = Manifest.permission.READ_CONTACTS
        val gestore = shadowOf(app.packageManager)
        chiedi(Permesso.PERSONE) { it.rispondi(false, persone); assertNull("al primo no non si insiste", shadowOf(it).nextStartedActivityForResult?.takeIf { p -> p.intent.action?.startsWith("android.settings") == true }) }
        // Al secondo no Android ha ancora fatto la sua domanda, e una pagina subito dopo sarebbe insistere.
        gestore.setShouldShowRequestPermissionRationale(persone, true)
        assertEquals(StatoPermesso.NEGATO, chiedi(Permesso.PERSONE) { gestore.setShouldShowRequestPermissionRationale(persone, false); it.rispondi(false, persone) })
        val esito = chiedi(Permesso.PERSONE) {
            it.rispondi(false, persone)
            it.tornaDa(Settings.ACTION_APPLICATION_DETAILS_SETTINGS) { shadowOf(app).grantPermissions(persone) }
        }
        assertEquals("ciò che l'utente accende in quella pagina vale", StatoPermesso.DATO, esito)
    }

    @Test
    fun `chi accetta le notifiche ha l'ascolto acceso, e resta acceso`() {
        val esito = chiedi(Permesso.NOTIFICHE) {
            assertTrue("deve essere acceso per comparire nell'elenco di Android", componenti.acceso(Componente.ASCOLTO))
            it.tornaDa(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS, ::accettaLeNotifiche)
        }
        assertEquals(StatoPermesso.DATO, esito)
        assertTrue(componenti.acceso(Componente.ASCOLTO))
    }

    @Test
    fun `chi rifiuta ritrova il componente spento, anche se era già acceso`() {
        for (acceso in listOf(false, true)) {
            if (acceso) componenti.accendi(Componente.ASCOLTO)
            assertEquals(StatoPermesso.NEGATO, chiedi(Permesso.NOTIFICHE) { it.tornaDa(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS) })
            assertFalse(componenti.acceso(Componente.ASCOLTO))
        }
    }

    @Test
    fun `chi aveva già detto sì ritrova il componente acceso senza una domanda`() {
        accettaLeNotifiche()
        assertEquals(StatoPermesso.DATO, chiedi(Permesso.NOTIFICHE) { assertNull(shadowOf(it).nextStartedActivityForResult) })
        assertTrue(componenti.acceso(Componente.ASCOLTO))
    }
}
