package red.filo.app.aree.azioni

import android.app.AlarmManager
import android.app.Application
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlin.math.abs
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.esegui
import red.filo.app.comune.servizi

/** Con l'orologio, le mappe, il calendario e i messaggi veri del telefono: che si aprano davvero sopra Filo. */
@RunWith(AndroidJUnit4::class)
class AzioniSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    private fun conFiloDavanti(prova: suspend () -> Unit) {
        ActivityScenario.launch(AttivitaPrincipale::class.java).use {
            it.moveToState(Lifecycle.State.RESUMED)
            runBlocking { prova() }
        }
    }

    private suspend fun fa(azione: String, vararg argomenti: Pair<String, Any>): EsitoAzione =
        app.servizi.run { esegui(aree.azioni.first { it.nome == azione }, JSONObject(argomenti.toMap()), daFuori = false).esito }

    private fun siApre(azione: String, vararg argomenti: Pair<String, Any>) = conFiloDavanti {
        val esito = fa(azione, *argomenti)
        assertTrue(esito.frase, esito is EsitoAzione.Fatta)
        withTimeout(20_000) { Davanti.adesso.first { !it } }
        takeScreenshot().writeToTestStorage(azione)
    }

    @Test
    fun laSvegliaÈDavveroNellOrologio() = conFiloDavanti {
        val ora = LocalTime.now().plusMinutes(3).withSecond(0).withNano(0)
        val esito = fa("metti_sveglia", "ora" to ora.toString(), "nome" to "prova")
        assertTrue(esito.frase, esito is EsitoAzione.Fatta)
        val giorno = if (ora < LocalTime.now()) LocalDate.now().plusDays(1) else LocalDate.now()
        val attesa = giorno.atTime(ora).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val prossima = app.getSystemService(AlarmManager::class.java).nextAlarmClock
        assertTrue("prossima sveglia: ${prossima?.triggerTime}, attesa $attesa", prossima != null && abs(prossima.triggerTime - attesa) < 60_000)
    }

    @Test
    fun leMappeSiAprono() = siApre("apri_mappe", "meta" to "via Mazzini 12, Bologna")

    @Test
    fun ilCalendarioSiApreCompilato() = siApre("prepara_evento", "titolo" to "Cliente inventato", "inizio" to "${LocalDate.now().plusDays(4)}T15:00")

    @Test
    fun ilMessaggioSiApreScritto() = siApre("prepara_messaggio", "persona" to "+39 333 000 0000", "testo" to "Prova di Filo")
}
