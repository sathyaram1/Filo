package red.filo.app.aree.mani

import android.graphics.Bitmap
import android.graphics.Color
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

    @Test
    fun `il nero cade sul codice anche se la finestra non comincia dall'angolo`() {
        // La finestra comincia a 100, 40: sullo schermo il codice sta fra 120 e 160, e fra 60 e 80.
        val codice = Zona(120, 60, 160, 80)
        fun esce(dove: Zona?): Bitmap {
            val foto = Bitmap.createBitmap(100, 80, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.WHITE) }
            return TelefonoVero.coperta(foto, dove, listOf(codice), 100, 40)!!
        }
        fun Bitmap.nero(x: Int, y: Int) = getPixel(x, y) == Color.BLACK
        val intera = esce(null)
        // Di un rettangolo pieno Robolectric disegna il contorno: si guarda dove cadono i quattro lati.
        for ((x, y) in listOf(20 to 30, 60 to 30, 40 to 20, 40 to 40)) assertTrue("$x,$y è il bordo del codice", intera.nero(x, y))
        for ((x, y) in listOf(18 to 30, 62 to 30, 40 to 18, 40 to 42)) assertFalse("$x,$y si vede", intera.nero(x, y))
        // Il ritaglio comincia dentro il codice, a 40, 10 della foto.
        val ritaglio = esce(Zona(140, 50, 200, 120))
        assertEquals(60 to 70, ritaglio.width to ritaglio.height)
        for ((x, y) in listOf(5 to 10, 20 to 20, 5 to 30)) assertTrue("$x,$y è il bordo del codice", ritaglio.nero(x, y))
        for ((x, y) in listOf(22 to 20, 8 to 8, 8 to 32)) assertFalse("$x,$y si vede", ritaglio.nero(x, y))
    }

    private fun View.accetta(segni: Int): Boolean {
        val dito = MotionEvent.obtain(0, 0, MotionEvent.ACTION_DOWN, 1, arrayOf(MotionEvent.PointerProperties()), arrayOf(MotionEvent.PointerCoords()), 0, 0, 1f, 1f, 0, 0, 0, segni)
        return onFilterTouchEventForSecurity(dito).also { dito.recycle() }
    }
}
