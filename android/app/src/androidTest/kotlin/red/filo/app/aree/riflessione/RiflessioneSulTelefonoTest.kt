package red.filo.app.aree.riflessione

import android.os.ParcelFileDescriptor
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.WorkInfo
import androidx.work.WorkManager
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Il telefono vero decide quando si lavora: la coda dei lavori di Android, il cavo e lo schermo. Nessuna domanda parte. */
@RunWith(AndroidJUnit4::class)
class RiflessioneSulTelefonoTest {
    private val strumenti = InstrumentationRegistry.getInstrumentation()
    private val app = strumenti.targetContext.applicationContext
    private val ambito = CoroutineScope(Dispatchers.Default)

    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(strumenti.uiAutomation.executeShellCommand(comando)).use { it.readBytes() }.decodeToString()

    @After
    fun comePrima() {
        ambito.cancel()
        shell("dumpsys battery reset")
        shell("input keyevent KEYCODE_WAKEUP")
        shell("wm dismiss-keyguard")
    }

    private inner class Prova {
        val partita = CountDownLatch(1)
        val finita = CountDownLatch(1)
        init { ambito.launch { finchéFermo(app) { partita.countDown(); awaitCancellation() }; finita.countDown() } }
        fun parte() = partita.await(10, TimeUnit.SECONDS)
        fun finisce() = finita.await(20, TimeUnit.SECONDS)
    }

    @Test
    fun lavoraColCavoASchermoSpentoESiFermaAppenaCambia() {
        shell("dumpsys battery set ac 1")
        Prova().run { assertTrue("a schermo acceso non resta", finisce()); assertFalse("a schermo acceso non parte", parte()) }

        shell("input keyevent KEYCODE_SLEEP")
        Thread.sleep(3_000)
        Prova().run {
            assertTrue("col cavo e lo schermo spento parte", parte())
            shell("input keyevent KEYCODE_WAKEUP")
            assertTrue("lo schermo acceso la ferma", finisce())
        }

        shell("input keyevent KEYCODE_SLEEP")
        Thread.sleep(3_000)
        Prova().run {
            assertTrue(parte())
            shell("dumpsys battery unplug")
            assertTrue("il cavo staccato la ferma", finisce())
        }
    }

    @Test
    fun ilGiroRestaScrittoInAndroidColleSueCondizioniESpentoSeNeVa() {
        fun vive() = WorkManager.getInstance(app).getWorkInfosForUniqueWork("riflessione_giro").get(10, TimeUnit.SECONDS).filter { !it.state.isFinished }
        fun entro(vero: () -> Boolean) = (1..100).any { vero().also { ok -> if (!ok) Thread.sleep(100) } }
        Giro.accendi(app)
        assertTrue(entro { vive().size == 1 })
        val lavoro: WorkInfo = vive().single()
        assertTrue(lavoro.constraints.requiresCharging() && lavoro.constraints.requiresDeviceIdle())
        Giro.spegni(app)
        assertTrue(entro { vive().isEmpty() })
        Giro.accendi(app)
    }
}
