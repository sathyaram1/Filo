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
class Giro1R10 {
    @Test
    fun `r10 i rimandi che il PC conosce dicono dove portano anche sul telefono`() {
        val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
        val mosse = Mosse(app, Sguardo())
        val muti = listOf(
            "https://l.instagram.com/?u=https%3A%2F%2Faltro.net%2F",
            "https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Faltro.net%2F&data=05",
            "https://out.reddit.com/t3_x?url=https%3A%2F%2Faltro.net%2F",
        ).filter { "ti porta a altro.net" !in mosse.di(it).frase }
        assertEquals(emptyList<String>(), muti)
    }
}
