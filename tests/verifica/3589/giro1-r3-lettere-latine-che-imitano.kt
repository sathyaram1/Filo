package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

/** Il nome di un marchio scritto con una lettera latina che ne imita un'altra: sul PC Filo li riconosce tutti. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R3 {
    @Test
    fun `r3 una lettera latina col segno sotto, senza puntino o corsiva si dice prima del tocco`() {
        val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
        val mosse = Mosse(app, Sguardo())
        val finti = listOf("p\u1EA1ypal.com", "p\u0251ypal.com", "paypa\u0131.com", "f\u0131neco.it", "tw\u0131tter.com", "\u0137raken.com", "p\u0101ypal.com", "ap\u1E57le.com")
        val zitti = finti.filter { !mosse.di("https://$it/accedi").frase.startsWith("Attenzione: $it usa lettere") }
        assertEquals("aperti senza un avviso", emptyList<String>(), zitti)
    }
}
