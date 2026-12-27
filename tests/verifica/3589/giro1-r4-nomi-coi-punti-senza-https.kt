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
class Giro1R4 {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
    private val mosse = Mosse(app, Sguardo())

    @Test
    fun `r4 un indirizzo senza https si apre protetto qualunque sia la sua fine`() {
        for (sito in listOf("menu.ristorante.it", "menu.ristorante.fr", "menu.ristorante.info")) assertEquals("Apri $sito", mosse.di(sito).frase)
    }

    @Test
    fun `r4 una sigla coi punti si copia, non diventa un sito`() {
        for (sigla in listOf("SN.1234.AB", "12.345.AB", "v1.0.beta")) assertEquals("Copia $sigla", mosse.di(sigla).frase)
    }
}
