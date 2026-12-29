package red.filo.app.aree.filtro

import android.app.Application
import android.content.ComponentName
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.finti.ProvaStrade

/** Esplorazione: quanto suono si sente per ogni strada. Fallisce apposta, così il registro della corsa porta i numeri. */
@RunWith(AndroidJUnit4::class)
class StradeSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val audio = app.getSystemService(AudioManager::class.java)
    private val note = StringBuilder()

    private fun shell(comando: String): String = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(comando)
        .let { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).bufferedReader().use { r -> r.readText() } }

    private val daShell by lazy { if (shell("id -u").trim() == "0") "su shell " else "" }

    private val eventi = java.util.Collections.synchronizedList(mutableListOf<Pair<Long, String>>())
    private fun segna(cosa: String) { eventi += SystemClock.elapsedRealtime() to cosa }

    @Test
    fun quantoSuonoSiSente() {
        val sente = object : AudioManager.AudioPlaybackCallback() {
            override fun onPlaybackConfigChanged(configs: MutableList<AudioPlaybackConfiguration>) =
                segna("audio " + configs.joinToString(",") { AudioAttributes.Builder().build().let { _ -> "u${it.audioAttributes.usage}" } }.ifEmpty { "zitto" })
        }
        audio.registerAudioPlaybackCallback(sente, Handler(Looper.getMainLooper()))
        val chi = ComponentName(app, ProvaStrade::class.java).flattenToString()
        app.packageManager.setComponentEnabledSetting(ComponentName(app, ProvaStrade::class.java), android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED, android.content.pm.PackageManager.DONT_KILL_APP)
        shell("cmd notification allow_listener $chi")
        val fine = SystemClock.elapsedRealtime() + 20_000
        while (ProvaStrade.vivo == null && SystemClock.elapsedRealtime() < fine) Thread.sleep(100)
        note.append("agganciato ${ProvaStrade.vivo != null}; volume ${audio.getStreamVolume(AudioManager.STREAM_NOTIFICATION)} modo ${audio.ringerMode}\n")
        val strade: List<Pair<String, (ProvaStrade, StatusBarNotification) -> Unit>> = listOf(
            "niente" to { _, _ -> },
            "togli" to { s, n -> s.cancelNotification(n.key) },
            "rimanda" to { s, n -> if (eventi.count { it.second == "arrivo" } == 1) s.snoozeNotification(n.key, 3000) },
        )
        for ((nome, strada) in strade) for (giro in 1..4) {
            eventi.clear()
            ProvaStrade.arrivo = { s, n -> segna("arrivo"); runCatching { strada(s, n) }.onFailure { segna("errore $it") }; segna("fatto") }
            val da = SystemClock.elapsedRealtime()
            shell("${daShell}cmd notification post -t Prova $nome$giro Testo:$giro")
            Thread.sleep(if (nome == "rimanda") 7000 else 4000)
            note.append("$nome $giro: ").append(synchronized(eventi) { eventi.joinToString(" | ") { "${it.first - da} ${it.second}" } }).append("\n")
        }
        ProvaStrade.arrivo = null
        note.append("canali: ").append(runCatching { ProvaStrade.vivo!!.getNotificationChannels("com.android.shell", android.os.Process.myUserHandle()).size.toString() }.getOrElse { it.toString() }).append("\n")
        note.append(shell("dumpsys audio").lines().filter { "player piid" in it || "event:" in it }.takeLast(60).joinToString("\n") { it.trim().take(170) }).append("\n")
        note.append(shell("dumpsys notification").lines().filter { "shell_cmd" in it || "mSound" in it || "mVibr" in it }.take(12).joinToString("\n") { it.trim().take(250) })
        shell("cmd notification disallow_listener $chi")
        app.packageManager.setComponentEnabledSetting(ComponentName(app, ProvaStrade::class.java), android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED, android.content.pm.PackageManager.DONT_KILL_APP)
        audio.unregisterAudioPlaybackCallback(sente)
        fail(note.toString().replace("\n", " ¶ "))
    }
}
