package red.filo.app.aree.azioni

import android.app.AlarmManager
import android.app.Application
import android.content.Intent
import android.os.ParcelFileDescriptor.AutoCloseInputStream
import android.provider.AlarmClock
import android.provider.CalendarContract
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlin.math.abs
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.fai
import red.filo.app.comune.servizi

/** Con l'orologio, le mappe, il calendario e i messaggi veri del telefono: che si aprano davvero sopra Filo. */
@RunWith(AndroidJUnit4::class)
class AzioniSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    private fun conFiloDavanti(prova: suspend () -> Unit) {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use {
            it.moveToState(Lifecycle.State.RESUMED)
            try {
                runBlocking { prova() }
            } finally {
                fermaLeAltreApp()
            }
        }
    }

    /** Un'app rimasta aperta, o una sveglia che suona, toglierebbe Filo da davanti alle prove dopo. Ferma l'app, ferma le sue sveglie. */
    private fun fermaLeAltreApp() {
        val aperte = listOf(
            Intent(AlarmClock.ACTION_SET_ALARM),
            Intent(Intent.ACTION_VIEW, "geo:0,0?q=x".toUri()),
            Intent(Intent.ACTION_VIEW, "https://www.google.com/maps/".toUri()),
            Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI),
            Intent(Intent.ACTION_SENDTO, "smsto:1".toUri()),
        ).flatMap { app.packageManager.queryIntentActivities(it, 0) }.map { it.activityInfo.packageName }.toSet() - app.packageName - "android"
        val telefono = InstrumentationRegistry.getInstrumentation().uiAutomation
        // L'uscita si legge fino in fondo: è così che si aspetta la fine del comando.
        for (altra in aperte) AutoCloseInputStream(telefono.executeShellCommand("am force-stop $altra")).use { it.readBytes() }
    }

    /** Come dopo il sì: qui si guarda cosa fa l'azione, e non se chiede. */
    private suspend fun fa(azione: String, vararg argomenti: Pair<String, Any>): EsitoAzione =
        app.servizi.aree.azioni.first { it.nome == azione }.fai(JSONObject(argomenti.toMap()), System.currentTimeMillis())

    private fun siApre(azione: String, vararg argomenti: Pair<String, Any>) = conFiloDavanti {
        val esito = fa(azione, *argomenti)
        assertTrue(esito.frase, esito is EsitoAzione.Fatta)
        withTimeout(20_000) { Davanti.adesso.first { !it } }
        takeScreenshot().writeToTestStorage(azione)
    }

    @Test
    fun laSvegliaÈDavveroNellOrologio() = conFiloDavanti {
        // Lontana: non deve suonare mentre girano le altre prove.
        val ora = LocalTime.now().plusHours(1).withSecond(0).withNano(0)
        val esito = fa("metti_sveglia", "ora" to ora.toString(), "nome" to "prova")
        assertTrue(esito.frase, esito is EsitoAzione.Fatta)
        val giorno = if (ora < LocalTime.now()) LocalDate.now().plusDays(1) else LocalDate.now()
        val attesa = giorno.atTime(ora).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val sveglie = app.getSystemService(AlarmManager::class.java)
        // Sul telefono finto l'orologio, aperto per la prima volta, può metterci più dell'attesa di Filo a scriverla.
        val scritta = withTimeoutOrNull(20_000) {
            while (sveglie.nextAlarmClock?.let { abs(it.triggerTime - attesa) < 60_000 } != true) delay(250)
            true
        }
        assertTrue("prossima sveglia: ${sveglie.nextAlarmClock?.triggerTime}, attesa $attesa", scritta == true)
    }

    @Test
    fun leMappeSiAprono() = siApre("apri_mappe", "meta" to "via Mazzini 12, Bologna")

    @Test
    fun ilCalendarioSiApreCompilato() = siApre("prepara_evento", "titolo" to "Cliente inventato", "inizio" to "${LocalDate.now().plusDays(4)}T15:00")

    @Test
    fun ilMessaggioSiApreScritto() = siApre("prepara_messaggio", "persona" to "+39 333 000 0000", "testo" to "Prova di Filo")
}
