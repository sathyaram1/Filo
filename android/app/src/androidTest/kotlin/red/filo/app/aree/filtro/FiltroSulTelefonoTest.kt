package red.filo.app.aree.filtro

import android.app.Application
import android.app.NotificationManager
import android.content.ComponentName
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Componente
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi

/** Il suono si toglie e si rimette davvero, su notifiche vere di un'altra app (la shell). Il modello qui non c'è: ciò che si ferma deve suonare. */
@RunWith(AndroidJUnit4::class)
class FiltroSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val audio = app.getSystemService(AudioManager::class.java)
    private val fonti get() = Filtro.di(servizi).motore.fonti
    private val servizio = ComponentName(app.packageName, "red.filo.app.aree.ascolto.ServizioAscolto").flattenToString()

    private val inizio = SystemClock.elapsedRealtime()
    private val racconto = CopyOnWriteArrayList<String>()
    private fun segna(cosa: String) { racconto += "${SystemClock.elapsedRealtime() - inizio} $cosa" }

    /** Da quando a quando si sente il suono di una notifica: ogni passo è l'ora e se suona. */
    private val audioVisto = CopyOnWriteArrayList<Pair<Long, Boolean>>()
    private val orecchio = object : AudioManager.AudioPlaybackCallback() {
        override fun onPlaybackConfigChanged(configs: List<AudioPlaybackConfiguration>) {
            val suona = configs.any { it.audioAttributes.usage == AudioAttributes.USAGE_NOTIFICATION }
            audioVisto += SystemClock.elapsedRealtime() to suona
            segna(if (suona) "suona" else "tace")
        }
    }

    /** I millisecondi in cui si è sentito: sul telefono finto una notifica lasciata stare ne fa circa 1.800. */
    private fun suonato(): Long {
        val passi = audioVisto.toList() + (SystemClock.elapsedRealtime() to false)
        return passi.zipWithNext().filter { (da, _) -> da.second }.sumOf { (da, a) -> a.first - da.first }
    }

    private fun shell(comando: String): String = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(comando)
        .let { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).bufferedReader().use { r -> r.readText() } }

    /** Con adb da root il comando non ha un'app a cui dare la notifica, e la perde in silenzio. */
    private val daShell by lazy { if (shell("id -u").trim() == "0") "su shell " else "" }

    private fun manda(nome: String) {
        segna("mando $nome")
        shell("${daShell}cmd notification post -t Prova $nome Testo:$nome")
    }

    private fun finche(cosa: String, vero: () -> Boolean) {
        val fine = System.currentTimeMillis() + 20_000
        while (!vero()) {
            if (System.currentTimeMillis() > fine) fail("mai successo: $cosa | possono: ${Copie(app).possono()} | $racconto | mie: ${avvisi.activeNotifications.map { "${it.tag} ${it.notification.channelId}" }} | ${shell("logcat -d").lines().filter { " Filo " in it }.takeLast(20)}")
            Thread.sleep(50)
        }
        segna(cosa)
    }

    private fun righe() = runBlocking { servizi.archivio.notifiche().ultimeDi("com.android.shell", 100) }
    private fun copia(nome: String) = avvisi.activeNotifications.find { it.tag?.startsWith("filtro:") == true && it.notification.extras.getCharSequence("android.text").toString() == "Testo:$nome" }?.notification?.channelId

    @After
    fun spegni() {
        audio.unregisterAudioPlaybackCallback(orecchio)
        Filtro.spegni(servizi)
        shell("cmd notification disallow_listener $servizio")
        servizi.componenti.spegni(Componente.ASCOLTO)
        avvisi.cancelAll()
    }

    @Test
    fun unaFonteZittitaTaceESeNonSiPuoGiudicareSuona() {
        audio.registerAudioPlaybackCallback(orecchio, Handler(Looper.getMainLooper()))
        if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) shell("pm grant ${app.packageName} android.permission.POST_NOTIFICATIONS")
        servizi.componenti.accendi(Componente.ASCOLTO)
        shell("cmd notification allow_listener $servizio")
        finche("il permesso") { servizi.permessi.stato(Permesso.NOTIFICHE) == StatoPermesso.DATO }
        manda("uno")
        finche("registrata") { righe().any { it.testo == "Testo:uno" } }
        val fonte = fonteDaZittire(righe().first())
        runBlocking { fonti.cambia(fonte, Come.ZITTA) }
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        finche("acceso") { Filtro.di(servizi).motore.riguarda("") }
        Thread.sleep(3_000)

        for (nome in listOf("due", "tre", "quattro")) {
            audioVisto.clear()
            manda(nome)
            finche("$nome senza suono") { copia(nome) == Copie.MUTO }
            Thread.sleep(3_000)
            assertTrue("$nome si è sentita: $racconto", suonato() < 500)
        }

        // Zittita da Filo: la ferma, ma nessuno la può giudicare.
        runBlocking { servizi.archivio.fonti().run { scrivi(leggi(fonte.chiave)!!.copy(regola = null, zittitaIl = 1)) } }
        Thread.sleep(1_000)
        audioVisto.clear()
        manda("cinque")
        finche("cinque suona") { copia("cinque") == Copie.SUONA }
        Thread.sleep(3_000)
        assertTrue("la fermata non si è sentita: $racconto", suonato() > 1_000)
        val restate = shell("dumpsys notification --noredact").lines().filter { "NotificationRecord(" in it && "com.android.shell" in it }
        assertTrue("l'originale resta accanto alla copia: $restate", restate.none { r -> listOf("due", "tre", "quattro", "cinque").any { "tag=$it " in r } })
    }
}
