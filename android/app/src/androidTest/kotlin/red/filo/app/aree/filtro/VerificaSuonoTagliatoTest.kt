package red.filo.app.aree.filtro

import android.app.Application
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.improntaDellaChiave
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.TendinaFinta

/** Quanto si sente il suono di un messaggio che conta, se nella stessa chat zittita ne arriva subito uno inutile. Sta in androidTest. */
@RunWith(AndroidJUnit4::class)
class VerificaSuonoTagliatoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val audio = app.getSystemService(AudioManager::class.java)

    private class Giudicante : Modello {
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            delay(800)
            for (riga in (richiesta.messaggi.single() as Messaggio.DellUtente).testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = "ahah" in riga.getString("testo")
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"perche":"prova","aspetta":${!inutile},"esito":"${if (inutile) "da_parte" else "suona"}","rumore":$inutile,"frase":"in breve"}""" + "\n"))
            }
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    private val servizi = ServiziFinti(app, listOf(AreaDelRegistro(), Filtro), modello = Giudicante()).also { it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO }
    private val motore = Motore(servizi)
    private val tendina = TendinaFinta()
    private var ora = System.currentTimeMillis() - 3_600_000

    private val inizio = SystemClock.elapsedRealtime()
    private val racconto = CopyOnWriteArrayList<String>()
    private fun segna(cosa: String) { racconto += "${SystemClock.elapsedRealtime() - inizio} $cosa" }
    private val audioVisto = CopyOnWriteArrayList<Pair<Long, Boolean>>()
    private val orecchio = object : AudioManager.AudioPlaybackCallback() {
        override fun onPlaybackConfigChanged(configs: List<AudioPlaybackConfiguration>) {
            val suona = configs.any { it.audioAttributes.usage == AudioAttributes.USAGE_NOTIFICATION }
            audioVisto += SystemClock.elapsedRealtime() to suona
            segna(if (suona) "suona" else "tace")
        }
    }
    private fun suonato() = (audioVisto.toList() + (SystemClock.elapsedRealtime() to false)).zipWithNext().filter { (da, _) -> da.second }.sumOf { (da, a) -> a.first - da.first }

    private fun shell(comando: String): String = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(comando)
        .let { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).bufferedReader().use { r -> r.readText() } }

    private fun manda(chi: String, testo: String, chat: String) = runBlocking {
        ora += 60_000
        segna("arriva $testo")
        val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(chat).setGroupConversation(true).addMessage(testo, ora, Person.Builder().setName(chi).build())
        val n = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setStyle(stile)
            .setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE)).build()
        val sbn = StatusBarNotification("finta.chat", "finta.chat", chat.hashCode(), null, 10_001, 1, 0, n, Process.myUserHandle(), ora)
        val riga = RigaNotifica(chiave = improntaDellaChiave(sbn.key), pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = chat, mittente = chi, titolo = null, testo = testo, coperta = false, quando = ora, giorno = LocalDate.now().toString(), suonata = true)
        val arrivo = Arrivo(sbn, listOf(riga), true, false, tendina)
        val tolta = motore.subito(arrivo)
        motore.registrata(arrivo, listOf(riga.copy(id = servizi.archivio.notifiche().aggiungi(riga))), tolta)
        tolta
    }

    @After
    fun chiudi() {
        audio.unregisterAudioPlaybackCallback(orecchio)
        servizi.chiudi()
        avvisi.cancelAll()
    }

    private fun giro(chat: String, dopo: Long?): Long {
        audioVisto.clear()
        assertTrue("si ferma", manda("Luca", "Nina ci sei giovedì?", chat))
        if (dopo != null) { Thread.sleep(dopo); manda("Marco", "ahah due", chat) }
        Thread.sleep(5_000)
        return suonato().also { segna("sentito $it ms"); avvisi.cancelAll(); Thread.sleep(1_500) }
    }

    @Test
    fun r1UnaRisataSubitoDopoNonTagliaIlSuonoDiCiòCheConta() {
        audio.registerAudioPlaybackCallback(orecchio, Handler(Looper.getMainLooper()))
        if (!avvisi.areNotificationsEnabled()) shell("pm grant ${app.packageName} android.permission.POST_NOTIFICATIONS")
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        motore.avvia()
        val fine = System.currentTimeMillis() + 10_000
        while (!motore.riguarda("")) { check(System.currentTimeMillis() < fine); Thread.sleep(50) }
        runBlocking { listOf("a", "b", "c", "d", "e").forEach { motore.fonti.corretta(RigaNotifica(chiave = it, pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = it, mittente = "x", titolo = null, testo = "x", coperta = false, quando = 1, giorno = "2026-01-01", suonata = true, giudizio = RigaNotifica.Giudizio.NON_DOVEVA_SUONARE)) } }
        Thread.sleep(2_000)
        val sola = giro("a", null)
        val seguite = listOf("b" to 1_200L, "c" to 1_500L, "d" to 1_900L, "e" to 2_400L).associate { (chat, dopo) -> dopo to giro(chat, dopo) }
        val detto = "da sola si sente $sola ms; con una risata dopo tot ms: $seguite | $racconto"
        android.util.Log.i("Filo", "SONDA $detto")
        assertTrue(detto, sola > 1_000 && seguite.values.all { it > sola - 300 })
    }
}
