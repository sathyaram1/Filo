package red.filo.app.aree.mani

import android.media.AudioManager
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowWindowManagerImpl
import red.filo.app.comune.SenzaAree

/** Le difese che stanno negli occhi e nelle mani veri, e che un telefono finto salterebbe. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class TelefonoVeroTest {
    private val servizio = Robolectric.buildService(ServizioMani::class.java).create().get()

    @Test
    fun `un elemento cambiato un istante prima del tocco non si tocca`() {
        val telefono = TelefonoVero(servizio) { true }.apply { collega {} }
        val premuti = mutableListOf<Int>()
        fun pulsante() = AccessibilityNodeInfo().apply {
            text = "Apri"; className = "android.widget.Button"; packageName = CHAT; isClickable = true; isVisibleToUser = true; isEnabled = true
            shadowOf(this).setOnPerformActionListener { azione, _ -> premuti.add(azione) }
        }
        for (cambia in listOf<AccessibilityNodeInfo.() -> Unit>({ text = "Elimina tutto" }, { contentDescription = "Elimina" }, { isEnabled = false }, { isVisibleToUser = false }, { shadowOf(this).setRefreshReturnValue(false) })) {
            val n = pulsante()
            val letto = TelefonoVero.grezzo(n, emptyList())
            n.cambia()
            assertEquals(Riuscita.CAMBIATO, telefono.fai(letto, Gesto.Tocca))
        }
        assertEquals(emptyList<Int>(), premuti)
        assertEquals(Riuscita.SI, telefono.fai(TelefonoVero.grezzo(pulsante(), emptyList()), Gesto.Tocca))
        assertEquals(listOf(AccessibilityNodeInfo.ACTION_CLICK), premuti)
        telefono.scollega()
    }

    @Test
    fun `una chiamata che arriva, o che c'è già, ferma il compito`() {
        val audio = servizio.getSystemService(AudioManager::class.java)
        val successo = mutableListOf<Interruzione>()
        val telefono = TelefonoVero(servizio) { true }.apply { collega { successo += it } }
        assertEquals(emptyList<Interruzione>(), successo)
        audio.mode = AudioManager.MODE_RINGTONE
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(listOf(Interruzione.CHIAMATA), successo)
        telefono.scollega()
        TelefonoVero(servizio) { true }.apply { collega { successo += it } }.scollega()
        assertEquals(List(2) { Interruzione.CHIAMATA }, successo)
        audio.mode = AudioManager.MODE_NORMAL
    }

    @Test
    fun `coperta da un'altra app la striscia non prende risposte, e Ferma sì`() {
        val sopra = StrisciaSopra(servizio) { false }
        val ambito = CoroutineScope(Dispatchers.Unconfined + Job())
        scena {
            sopra.motore = motore
            ambito.launch { sopra.mostra() }
            shadowOf(Looper.getMainLooper()).idle()
            val vista = Shadow.extract<ShadowWindowManagerImpl>(servizio.getSystemService(WindowManager::class.java)).views.last()
            compito { tocca(elemento("Invia")) }
            assertTrue(stato is Stato.Domanda)
            assertTrue(vista.accetta(0))
            for (coperta in listOf(MotionEvent.FLAG_WINDOW_IS_OBSCURED, MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED)) assertFalse(vista.accetta(coperta))
            motore.pausa("Prova")
            assertTrue(vista.accetta(MotionEvent.FLAG_WINDOW_IS_OBSCURED))
        }
        ambito.cancel()
    }

    @Test
    fun `premendo Filo non si ferma da solo, un dito sì`() {
        val telefono = TelefonoVero(servizio) { true }.apply { collega {} }
        val android = MotionEvent.obtain(0, 0, MotionEvent.ACTION_OUTSIDE, 0f, 0f, 0)
        val dito = MotionEvent.obtain(0, 0, MotionEvent.ACTION_OUTSIDE, 1, arrayOf(MotionEvent.PointerProperties()), arrayOf(MotionEvent.PointerCoords()), 0, 0, 1f, 1f, 4, 0, 0, 0)
        assertFalse(telefono.suo(android))
        val n = AccessibilityNodeInfo().apply { text = "Apri"; packageName = CHAT; isClickable = true; isVisibleToUser = true; isEnabled = true }
        telefono.fai(TelefonoVero.grezzo(n, emptyList()), Gesto.Tocca)
        assertTrue(telefono.suo(android))
        assertFalse(telefono.suo(dito))
        telefono.scollega()
    }

    private fun View.accetta(segni: Int): Boolean {
        val dito = MotionEvent.obtain(0, 0, MotionEvent.ACTION_DOWN, 1, arrayOf(MotionEvent.PointerProperties()), arrayOf(MotionEvent.PointerCoords()), 0, 0, 1f, 1f, 0, 0, 0, segni)
        return onFilterTouchEventForSecurity(dito).also { dito.recycle() }
    }
}
