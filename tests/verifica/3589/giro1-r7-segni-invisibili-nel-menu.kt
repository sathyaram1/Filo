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
class Giro1R7 {
    @Test
    fun `r7 in testa al menu niente segni che non si vedono o che girano la scrittura`() {
        val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
        val mosse = Mosse(app, Sguardo())
        val sporchi = listOf(
            "IBAN \u202E0987654321TI",
            "BEGIN:VCARD\nVERSION:3.0\nFN:Mario Rossi\nTEL:061234567\nNOTE:chiama il \u202E7654321 60\nEND:VCARD",
            "SMSTO:06123:ciao\u200B\u2066 bello",
        ).filter { testo -> mosse.di(testo).intero.any { Character.getType(it) == Character.FORMAT.toInt() } }
        assertEquals(emptyList<String>(), sporchi)
    }
}
