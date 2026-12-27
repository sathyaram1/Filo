package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class Giro2PiuTestiTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun `r3 più testi condivisi insieme arrivano tutti`() {
        val intento = Intent(Intent.ACTION_SEND_MULTIPLE).setType("text/plain").putCharSequenceArrayListExtra(Intent.EXTRA_TEXT, arrayListOf<CharSequence>("latte", "uova"))
        val arrivo = leggiArrivo(intento, app.contentResolver)
        assertEquals("$arrivo", 2, arrivo.pronti.size)
    }
}
