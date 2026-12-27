package red.filo.app.aree.qr

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.provider.CalendarContract
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.TimeZone
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/qr/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro2Contenuti {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
    private val mosse = Mosse(app, Sguardo())
    private fun tocca(testo: String): Intent = runBlocking { mosse.di(testo).fai() }.let { shadowOf(app).nextStartedActivity }

    @Test
    fun `r2 il nome di un luogo si legge con gli spazi`() =
        assertEquals("Apri nelle mappe: Duomo di Milano", mosse.di("geo:45.4642,9.19?q=Duomo%20di%20Milano").frase)

    @Test
    fun `r2 un luogo scritto col solo indirizzo apre quell'indirizzo, non un punto in mezzo al mare`() {
        val dove = Uri.decode(tocca("geo:0,0?q=Via Roma 12, Milano").dataString)
        assertTrue(dove, "Via Roma 12, Milano" in dove)
        assertFalse(dove, Regex("q=0(\\.0)?,0(\\.0)?\\(").containsMatchIn(dove))
    }

    @Test
    fun `r3 un evento con l'ora di New York finisce in calendario all'ora giusta`() {
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        try {
            val evento = "BEGIN:VEVENT\nSUMMARY:Riunione online\nDTSTART;TZID=America/New_York:20270614T150000\nDTEND;TZID=America/New_York:20270614T160000\nEND:VEVENT"
            assertEquals(
                ZonedDateTime.of(2027, 6, 14, 15, 0, 0, 0, ZoneId.of("America/New_York")).toInstant().toEpochMilli(),
                tocca(evento).getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, 0),
            )
        } finally {
            TimeZone.setDefault(prima)
        }
    }

    @Test
    fun `r4 un punto in fondo all'indirizzo non è un allarme`() {
        for (t in listOf("https://ristorante.it./menu", "www.ristorante.it.")) assertEquals(t, "Apri ristorante.it", mosse.di(t).frase.replace("it.", "it"))
    }

    @Test
    fun `r6 un'email per due persone va a tutte e due`() {
        val posta = tocca("mailto:info@esempio.it,prenota@esempio.it?cc=capo@esempio.it")
        assertEquals(listOf("info@esempio.it", "prenota@esempio.it"), posta.getStringArrayExtra(Intent.EXTRA_EMAIL)?.toList())
        assertEquals(listOf("capo@esempio.it"), posta.getStringArrayExtra(Intent.EXTRA_CC)?.toList())
    }

    @Test
    fun `r6 il quarto numero di un contatto arriva nella scheda`() {
        val scheda = tocca("BEGIN:VCARD\nVERSION:3.0\nFN:Bar Roma\nTEL:061111\nTEL:062222\nTEL:063333\nTEL:064444\nEND:VCARD")
        @Suppress("DEPRECATION")
        val tutto = scheda.extras!!.keySet().joinToString { "${scheda.extras!!.get(it)}" }
        assertTrue(tutto, "064444" in tutto)
    }
}
