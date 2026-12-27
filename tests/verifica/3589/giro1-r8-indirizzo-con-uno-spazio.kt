package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R8 {
    @Test
    fun `r8 un indirizzo con uno spazio nel nome del file si apre`() {
        val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
        val mossa = Mosse(app, Sguardo()).di("https://menu.ristorante.it/menu del giorno.pdf")
        assertEquals("Apri menu.ristorante.it" to "ristorante.it", mossa.frase to mossa.evidenza)
    }
}
