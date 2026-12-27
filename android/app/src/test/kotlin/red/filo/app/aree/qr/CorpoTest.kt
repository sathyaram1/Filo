package red.filo.app.aree.qr

import android.app.Application
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.os.PowerManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.SensorBuilder
import org.robolectric.shadows.SensorEventBuilder
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter
import red.filo.app.comune.SenzaAree

/** Quando la fotocamera non si accende mai, chiesto al telefono e non a un finto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class CorpoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val sensori = shadowOf(app.getSystemService(SensorManager::class.java))
    private val batteria = shadowOf(app.getSystemService(BatteryManager::class.java))
    private val vicinanza = SensorBuilder.newBuilder().setType(Sensor.TYPE_PROXIMITY).setMaximumRange(5f).build()
    private val corpo = CorpoVero(app)
    private val ambito = CoroutineScope(Dispatchers.Default)

    @Before
    fun ascolta() {
        sensori.addSensor(vicinanza)
        carica(80)
        ambito.launch { corpo.scosse().collect {} }
    }

    @After
    fun spegni() = ambito.cancel()

    private fun carica(quanto: Int, attaccato: Boolean = false) {
        batteria.setIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY, quanto)
        batteria.setIsCharging(attaccato)
    }

    private fun davanti(centimetri: Float) = sensori.sendSensorEventToListeners(SensorEventBuilder.newBuilder(vicinanza, floatArrayOf(centimetri)).build())

    private fun fotocamera(cosa: String) =
        ReflectionHelpers.callInstanceMethod<Unit>(shadowOf(app.getSystemService(CameraManager::class.java)), cosa, ClassParameter.from(String::class.java, "0"))

    /** L'ascolto comincia su un altro filo: il segnale si ripete finché arriva. */
    private fun dopo(vieta: Boolean, segnale: () -> Unit) = runBlocking {
        withTimeoutOrNull(5_000) {
            while (corpo.concede() == vieta) { segnale(); delay(20) }
        }
        assertEquals(!vieta, corpo.concede())
    }

    @Test
    fun `in tasca, o mentre un'altra app usa la fotocamera, no`() {
        dopo(vieta = false) {}
        dopo(vieta = true) { davanti(0f) }
        dopo(vieta = false) { davanti(5f) }
        dopo(vieta = true) { fotocamera("triggerOnCameraUnavailable") }
        dopo(vieta = false) { fotocamera("triggerOnCameraAvailable") }
    }

    @Test
    fun `con poca batteria o in risparmio energetico no, con poca batteria ma attaccato sì`() {
        dopo(vieta = false) {}
        dopo(vieta = true) { carica(15) }
        dopo(vieta = false) { carica(15, attaccato = true) }
        dopo(vieta = false) { carica(16) }
        dopo(vieta = true) { shadowOf(app.getSystemService(PowerManager::class.java)).setIsPowerSaveMode(true) }
    }
}
