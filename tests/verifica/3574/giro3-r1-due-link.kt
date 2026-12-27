package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.chi

@RunWith(AndroidJUnit4::class)
class Giro3DueLinkTest {
    private val archivi = ApplicationProvider.getApplicationContext<Application>().contentResolver

    /** «Copia» e «Condividi» di un argomento mandano fuori il suo `chi`. */
    @Test
    fun `r1 due link condivisi insieme si copiano tutti e due`() {
        for (testo in listOf("https://esempio.it/casa\nhttps://esempio.org/mare", "Meglio https://esempio.it/casa o https://esempio.org/mare")) {
            val pronti = leggiArrivo(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, testo), archivi).pronti
            val fuori = pronti.joinToString("\n") { it.chi }
            assertTrue("condiviso «$testo», copiandolo esce solo «$fuori»", "esempio.it/casa" in fuori && "esempio.org/mare" in fuori)
        }
    }
}
