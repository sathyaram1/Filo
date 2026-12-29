package red.filo.app.aree.sopraleapp

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.KeyguardManager
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.Settings
import android.util.Base64
import android.view.KeyEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.core.os.bundleOf
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Componente
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.servizi

private const val PROVA = "red.filo.prova"
private const val RUOLO = "android.app.role.ASSISTANT"

/** Sonda del giro di verifica: ogni caso finisce rosso di proposito, perché del telefono finto si leggono solo i messaggi. */
@RunWith(AndroidJUnit4::class)
class SondaSopraTest {
    private val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext
    private val dita = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val blocco = app.getSystemService(KeyguardManager::class.java)
    private val detto = StringBuilder()
    private var via = 0L

    private fun di(cosa: String) { detto.append(" ¶ [${SystemClock.uptimeMillis() - via}] $cosa") }
    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(dita.executeShellCommand(comando)).bufferedReader().use { it.readText() }
    private fun testi(n: AccessibilityNodeInfo): List<String> = listOfNotNull(n.text?.toString()) + (0 until n.childCount).mapNotNull(n::getChild).flatMap(::testi)
    private fun cerca(n: AccessibilityNodeInfo, quale: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? =
        if (quale(n)) n else (0 until n.childCount).firstNotNullOfOrNull { i -> n.getChild(i)?.let { cerca(it, quale) } }

    private fun nodo(pacchetto: String, quale: (AccessibilityNodeInfo) -> Boolean) = dita.rootInActiveWindow?.takeIf { it.packageName == pacchetto }?.let { cerca(it, quale) }
    private fun campo() = nodo(app.packageName) { it.isEditable && it.isFocused }
    private fun tastiera() = dita.windows.any { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
    private fun colTesto(testo: String) = nodo(app.packageName) { it.text?.toString() == testo }
    private fun tocca(n: AccessibilityNodeInfo) = Rect().also(n::getBoundsInScreen).let { shell("input tap ${it.centerX()} ${it.centerY()}") }

    private fun finche(cosa: String, quanto: Long = 20_000, ogni: Long = 100, vero: () -> Boolean): Boolean {
        val fine = SystemClock.uptimeMillis() + quanto
        while (!vero()) {
            if (SystemClock.uptimeMillis() > fine) { di("MAI: $cosa"); stato(); return false }
            SystemClock.sleep(ogni)
        }
        di("ok: $cosa")
        return true
    }

    private fun stato() = di(
        "bloccato=${blocco.isKeyguardLocked} davanti=${dita.rootInActiveWindow?.let { "${it.packageName} ${testi(it).take(12)}" }} " +
            shell("dumpsys activity activities").lines().filter { "topResumedActivity" in it || "mOccluded" in it }.joinToString("; ") { it.trim() },
    )

    private fun foto(nome: String) {
        val intera = dita.takeScreenshot() ?: return di("foto $nome: niente")
        val piccola = Bitmap.createScaledBitmap(intera.copy(Bitmap.Config.ARGB_8888, false), 270, 600, true)
        val byte = ByteArrayOutputStream().also { piccola.compress(Bitmap.CompressFormat.JPEG, 45, it) }.toByteArray()
        di("FOTO $nome <<${Base64.encodeToString(byte, Base64.NO_WRAP)}>>")
    }

    private fun gesto() {
        val ora = SystemClock.uptimeMillis()
        for (cosa in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) dita.injectInputEvent(KeyEvent(ora, ora, cosa, KeyEvent.KEYCODE_ASSIST, 0), true)
        di("gesto")
    }

    private fun scrivi(testo: String) {
        finche("campo e tastiera") { campo() != null && tastiera() }
        campo()?.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, bundleOf(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE to testo))
        finche("scritto $testo") { campo()?.text?.toString() == testo }
    }

    private fun manda(testo: String) {
        scrivi(testo)
        nodo(app.packageName) { it.contentDescription?.toString() == "Invia" }?.let(::tocca) ?: di("senza Invia")
        di("mandato $testo")
    }

    private fun nelFilo() = runBlocking { app.servizi.filo.flusso().first() }.map { it.cosa }
    private fun mandate(frase: String) = nelFilo().count { (it as? CosaNelFilo.Domanda)?.testo == frase }

    private fun blocca() {
        shell("locksettings set-pin 1379")
        shell("input keyevent KEYCODE_SLEEP")
        finche("bloccato") { blocco.isDeviceLocked }
        shell("input keyevent KEYCODE_WAKEUP")
        SystemClock.sleep(1_500)
    }

    private fun digitaIlPin() {
        val tasti = "1379".map { cifra -> nodo("com.android.systemui") { it.viewIdResourceName?.endsWith("/key$cifra") == true } }
        if (null in tasti) shell("input text 1379") else tasti.forEach { tocca(it!!) }
        shell("input keyevent KEYCODE_ENTER")
    }

    private fun sblocca() {
        shell("locksettings clear --old 1379")
        for (volta in 1..20) {
            if (!blocco.isKeyguardLocked) break
            shell("input keyevent KEYCODE_WAKEUP")
            shell("wm dismiss-keyguard")
            SystemClock.sleep(500)
        }
    }

    private fun racconta(prova: () -> Unit) {
        via = SystemClock.uptimeMillis()
        try { prova() } catch (e: Throwable) { di("LANCIATA $e"); runCatching(::stato) } finally { runCatching { sblocca() } }
        fail("SONDA$detto".replace("\n", " "))
    }

    @Before
    fun prepara() {
        dita.serviceInfo = dita.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS }
        app.servizi.componenti.accendi(Componente.ASSISTENTE)
        shell("cmd role add-role-holder --user 0 $RUOLO ${app.packageName} 1")
        finche("assistente") { app.packageName in Settings.Secure.getString(app.contentResolver, "assistant").orEmpty() }
        shell("am start -W -n $PROVA/.AttivitaDiProva --es schermata modulo")
        finche("altra app davanti") { dita.rootInActiveWindow?.packageName == PROVA }
    }

    @After
    fun rimetti() {
        shell("cmd role remove-role-holder --user 0 $RUOLO ${app.packageName} 1")
        app.servizi.componenti.spegni(Componente.ASSISTENTE)
        shell("am force-stop $PROVA")
        shell("am force-stop com.google.android.deskclock")
        shell("am force-stop com.android.deskclock")
        FrasiAMeta(app).run { tutte.forEach(::togli) }
    }

    @Test
    fun timerDaBloccato() = racconta {
        di("orologi: ${shell("cmd package query-activities --brief -a android.intent.action.SET_TIMER").replace("\n", ",")}")
        blocca()
        gesto()
        finche("barra") { campo() != null }
        manda("timer 12 minuti")
        for (volta in 1..12) { SystemClock.sleep(500); if (volta in listOf(1, 3, 6, 12)) stato() }
        foto("timer")
        di("filo: ${nelFilo().takeLast(2)}")
        di("timer: ${shell("dumpsys notification --noredact").lines().filter { "deskclock" in it && "NotificationRecord" in it }.take(3)}")
        di("allarmi: ${shell("dumpsys alarm").lines().filter { "deskclock" in it }.take(4)}")
        // Ancora la barra, subito dopo.
        if (campo() == null) { gesto(); SystemClock.sleep(1_500); stato(); foto("richiamata") }
        manda("accendi la torcia")
        SystemClock.sleep(1_500)
        stato()
        foto("torcia")
    }

    @Test
    fun svegliaDaBloccatoERichiamataSubito() = racconta {
        blocca()
        gesto()
        finche("barra") { campo() != null }
        manda("sveglia domani alle 5:17")
        SystemClock.sleep(700)
        stato()
        gesto()
        SystemClock.sleep(1_500)
        stato()
        foto("richiamata")
        di("prossima sveglia: ${app.getSystemService(android.app.AlarmManager::class.java).nextAlarmClock?.triggerTime?.let { java.util.Date(it) }}")
    }

    @Test
    fun sbloccoLento() = racconta {
        val frase = "riassumi-la-riunione-lenta"
        blocca()
        gesto()
        finche("barra") { campo() != null }
        manda(frase)
        finche("chiede") { colTesto("Sblocca per continuare") != null }
        foto("chiede")
        tocca(colTesto("Sblocca per continuare")!!)
        finche("tastierino") { dita.rootInActiveWindow?.packageName != app.packageName }
        SystemClock.sleep(9_000)
        stato()
        di("mandate prima: ${mandate(frase)}")
        finche("sbloccato", ogni = 3_000) { !blocco.isKeyguardLocked || false.also { digitaIlPin() } }
        finche("partita da sola", quanto = 8_000) { mandate(frase) == 1 }
        SystemClock.sleep(2_000)
        stato()
        foto("dopo lo sblocco")
        di("mandate: ${mandate(frase)} frasi=${FrasiAMeta(app).tutte.map { it.testo }} pila=${app.servizi.navigazione.pila.value}")
    }

    @Test
    fun tastoNellaTendinaETocchiFuori() = racconta {
        val tasto = "${app.packageName}/red.filo.app.aree.sopraleapp.TastoNellaTendina"
        di(shell("cmd statusbar add-tile $tasto"))
        SystemClock.sleep(1_500)
        shell("cmd statusbar expand-settings")
        SystemClock.sleep(1_500)
        foto("tendina")
        shell("cmd statusbar click-tile $tasto")
        finche("barra dal tasto") { campo() != null }
        foto("barra dal tasto")
        // Un tocco fuori cade sul pulsante dell'altra app, che non deve sentirlo.
        shell("input tap 540 700")
        finche("di nuovo l'altra app") { dita.rootInActiveWindow?.packageName == PROVA }
        SystemClock.sleep(800)
        stato()
        blocca()
        shell("cmd statusbar click-tile $tasto")
        finche("barra dal tasto, bloccato", quanto = 8_000) { campo() != null }
        stato()
        foto("tasto da bloccato")
        shell("cmd statusbar remove-tile $tasto")
    }

    @Test
    fun rispostaBrevePoiLunga() = racconta {
        gesto()
        finche("barra") { campo() != null }
        val filo = app.servizi.filo
        runBlocking {
            val d = filo.aggiungi(CosaNelFilo.Domanda("36 per 7,40 meno il 15%"))
            filo.aggiungi(CosaNelFilo.Risposta("**226,44 €**\n\n266,40 meno il 15%", finita = true, domanda = d.id))
        }
        SystemClock.sleep(1_500)
        stato()
        foto("risposta breve")
        runBlocking {
            val d = filo.aggiungi(CosaNelFilo.Domanda("e spiegami tutto"))
            filo.aggiungi(CosaNelFilo.Risposta((1..60).joinToString("\n\n") { "Paragrafo $it" }, finita = true, domanda = d.id))
        }
        SystemClock.sleep(3_000)
        stato()
        foto("risposta lunga")
        dita.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
        SystemClock.sleep(1_500)
        stato()
        if (dita.rootInActiveWindow?.packageName != PROVA) { dita.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK); SystemClock.sleep(1_500); di("secondo indietro"); stato() }
        // Girato con una frase a metà e la barra aperta.
        gesto()
        finche("barra") { campo() != null }
        scrivi("mezza frase girata")
        dita.setRotation(android.app.UiAutomation.ROTATION_FREEZE_90)
        SystemClock.sleep(3_000)
        stato()
        foto("girato")
        dita.setRotation(android.app.UiAutomation.ROTATION_FREEZE_0)
        SystemClock.sleep(2_000)
        stato()
        dita.setRotation(android.app.UiAutomation.ROTATION_UNFREEZE)
    }
}
