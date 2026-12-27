package red.filo.app.aree.qr

import android.app.Application
import android.content.Intent
import android.provider.ContactsContract.Intents.Insert
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/qr/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro3R1R2R4 {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val mosse = Mosse(app, Sguardo())

    @Before
    fun prepara() {
        app.conIDomini()
        app.leAppDiTutti()
    }

    private fun tocca(testo: String): Intent? = mosse.di(testo).let { runBlocking { it.fai() }; shadowOf(app).nextStartedActivity }

    @Test
    fun `r1 un avviso nomina il sito dove si finisce, non quello di passaggio`() {
        for (url in listOf("https://www.google.com/url?q=https://truffa.net/banca.apk", "https://poste.it@www.google.com/url?q=https://truffa.net/x")) {
            mosse.di(url).let { assertTrue("$url: «${it.frase}», in evidenza ${it.evidenza}", "truffa.net" in it.frase && it.evidenza == "truffa.net") }
        }
    }

    @Test
    fun `r1 se si finisce su un indirizzo accorciato si dice che è accorciato`() =
        assertTrue(mosse.di("https://www.google.com/url?q=https://bit.ly/x").frase, "accorciato" in mosse.di("https://www.google.com/url?q=https://bit.ly/x").frase)

    @Test
    fun `r2 i codici dei servizi che fanno QR dicono che l'indirizzo è accorciato`() {
        val zitti = listOf("https://me-qr.com/abc", "https://qr1.be/ABCD", "https://q-r.to/abc", "https://qrs.ly/abc", "https://l.ead.me/abc", "https://scan.page/p/abc", "https://amzn.to/abc")
            .filter { "accorciato" !in mosse.di(it).frase }
        assertEquals(emptyList<String>(), zitti)
    }

    @Test
    fun `r4 il numero di un contatto scritto da un iPhone arriva nella scheda`() =
        assertEquals("0612345", tocca("BEGIN:VCARD\nVERSION:3.0\nFN:Mario Rossi\nitem1.TEL:0612345\nitem1.X-ABLabel:casa\nEND:VCARD")?.getStringExtra(Insert.PHONE))

    @Test
    fun `r4 una rete con la password non si dice senza password`() {
        val rete = mosse.di("WIFI:S:Bar Roma;P:benvenuti2026;;").intero
        assertFalse(rete, "Senza password" in rete)
    }

    @Test
    fun `r4 il testo di un messaggio non si perde`() =
        assertEquals("Ciao", tocca("sms:+393331234567;body=Ciao")?.getStringExtra("sms_body"))

    @Test
    fun `r4 un numero scritto coi segni di percento si chiama`() = assertEquals("Chiama +39 06 1234567", mosse.di("tel:+39%2006%201234567").frase)

    /** Il controllo del PC li giudica tutti pericolosi o sospetti. */
    @Test
    fun `r5 una l al posto della i, o un marchio spezzato da un trattino, si dice prima del tocco`() {
        val zitti = listOf("mlcrosoft.com", "llnkedin.com", "unicredlt.it", "twltter.com", "flneco.it", "pay-pal.com").filter { "Attenzione" !in mosse.di("https://$it/accedi").frase }
        assertEquals(emptyList<String>(), zitti)
    }

    @Test
    fun `r4 la password di una rete scritta in minuscolo non resta nel filo`() =
        assertFalse(daTenere("Wifi:T:WPA;S:Bar Roma;P:benvenuti2026;;").orEmpty(), "benvenuti2026" in daTenere("Wifi:T:WPA;S:Bar Roma;P:benvenuti2026;;").orEmpty())
}
