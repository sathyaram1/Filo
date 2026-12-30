package red.filo.app.aree.chiedi

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelFileDescriptor.AutoCloseInputStream
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.CifraDelTelefono
import red.filo.app.comune.Navigazione
import red.filo.app.comune.servizi

/** Ciò che sul computer è finto: la cifra del telefono, gli avvisi, il lavoro che aspetta la rete. Nessuna domanda parte. */
@RunWith(AndroidJUnit4::class)
class ChiediSulTelefonoTest {
    private val strumenti = InstrumentationRegistry.getInstrumentation()
    private val app = strumenti.targetContext.applicationContext

    private fun diario() = AutoCloseInputStream(strumenti.uiAutomation.executeShellCommand("logcat -d -s ActivityTaskManager")).use { it.readBytes() }.decodeToString().lines().takeLast(15).joinToString("\n")

    @Test
    fun laChiaveCifrataDalTelefonoSiRileggeEUnaRovinataValeComeAssente() {
        val chiave = "sk-ant-api03-" + "ChiaveInventataPerLeProve_0001"
        val chiusa = CifraDelTelefono.chiudi(chiave)
        assertFalse("ChiaveInventata" in chiusa)
        assertEquals(chiave, CifraDelTelefono.apri(chiusa))
        assertNull(CifraDelTelefono.apri(chiusa.dropLast(6) + "AAAAAA"))
    }

    @Test
    fun lAvvisoNonSuonaEIlToccoApreIlFiloSuQuellaRisposta() {
        if (Build.VERSION.SDK_INT >= 33) strumenti.uiAutomation.grantRuntimePermission(app.packageName, Manifest.permission.POST_NOTIFICATIONS)
        val gestore = app.getSystemService(NotificationManager::class.java)
        val avvisi = AvvisiDelTelefono(app.servizi)
        fun mio() = gestore.activeNotifications.find { it.id == 4321 }
        fun entro(vero: () -> Boolean) = (1..200).any { vero().also { ok -> if (!ok) Thread.sleep(100) } }
        avvisi.risposta(4321, "Sono le **dieci**")
        assertTrue(entro { mio() != null })
        val avviso = mio()!!.notification
        assertEquals("Sono le dieci", avviso.extras.getCharSequence("android.text").toString())
        assertEquals(NotificationManager.IMPORTANCE_LOW, gestore.getNotificationChannel(avviso.channelId).importance)
        // Dalla casa, qualunque prova sia venuta prima: è da lì che si tocca un avviso. E quando c'è già: arrivando dopo coprirebbe Filo.
        val casa = app.packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)!!.activityInfo.packageName
        fun inCasa() = strumenti.uiAutomation.rootInActiveWindow?.packageName == casa
        if (!inCasa()) strumenti.uiAutomation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
        assertTrue("la casa", entro { inCasa() })
        avviso.contentIntent.send()
        val aperto = entro { app.servizi.navigazione.pila.value.any { it.schermata == Navigazione.FILO && it.argomento == "4321" } }
        // Un rifiuto di Android a chi apre da dietro sta solo nel suo diario.
        assertTrue(if (aperto) "" else "non si è aperto. Android dice: ${diario()}", aperto)
        avvisi.togliTutti()
        assertTrue(entro { mio() == null })
    }

    @Test
    fun ilLavoroCheFinisceLeDomandeRestaScrittoInAndroid() {
        LavoroInSottofondo.metti(app)
        assertEquals(1, WorkManager.getInstance(app).getWorkInfosForUniqueWork(LavoroInSottofondo.NOME).get(10, TimeUnit.SECONDS).size)
    }
}
