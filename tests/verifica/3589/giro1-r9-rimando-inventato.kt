package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

/** Un sito qualunque che porta scritto dentro l'indirizzo della banca: si apre lui, e il suo nome è quello in evidenza. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R9 {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
    private val mosse = Mosse(app, Sguardo())

    @Test
    fun `r9 il nome in evidenza è quello del sito che si apre, non quello che lui si scrive addosso`() {
        for (percorso in listOf("go?u", "link?x", "out?a", "url?q")) {
            val mossa = mosse.di("https://truffa.net/$percorso=https://www.poste.it")
            assertEquals(mossa.frase, "truffa.net", mossa.evidenza)
            assertEquals(mossa.frase, false, "ti porta a poste.it" in mossa.frase)
        }
    }
}
