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
private const val SISTEMA = "com.android.systemui"

/** Sonda del giro di verifica: ogni caso finisce rosso di proposito, perché del telefono finto si leggono solo i messaggi. */
@RunWith(AndroidJUnit4::class)
class SondaSopraTest {
    private val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext
    private val dita = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val blocco = app.getSystemService(KeyguardManager::class.java)
    private val detto = StringBuilder()
    private var via = 0L
    private val tasto = "${app.packageName}/red.filo.app.aree.sopraleapp.TastoNellaTendina"

    private fun di(cosa: String) { detto.append(" ¶ [${SystemClock.uptimeMillis() - via}] $cosa") }
    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(dita.executeShellCommand(comando)).bufferedReader().use { it.readText() }
    private fun testi(n: AccessibilityNodeInfo): List<String> = listOfNotNull(n.text?.toString()) + (0 until n.childCount).mapNotNull(n::getChild).flatMap(::testi)
    private fun cerca(n: AccessibilityNodeInfo, quale: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? =
        if (quale(n)) n else (0 until n.childCount).firstNotNullOfOrNull { i -> n.getChild(i)?.let { cerca(it, quale) } }

    private fun nodo(pacchetto: String, quale: (AccessibilityNodeInfo) -> Boolean) = dita.rootInActiveWindow?.takeIf { it.packageName == pacchetto }?.let { cerca(it, quale) }
    private fun campo() = nodo(app.packageName) { it.isEditable && it.isFocused }
    private fun tastiera() = dita.windows.any { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
    private fun dove(n: AccessibilityNodeInfo) = Rect().also(n::getBoundsInScreen)
    private fun tocca(r: Rect) = shell("input tap ${r.centerX()} ${r.centerY()}")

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
        "bloccato=${blocco.isKeyguardLocked} tastiera=${tastiera()} pila=${app.servizi.navigazione.pila.value} davanti=${dita.rootInActiveWindow?.let { "${it.packageName} ${testi(it).take(10)}" }} " +
            shell("dumpsys activity activities").lines().filter { "topResumedActivity" in it }.joinToString("; ") { it.trim() },
    )

    private fun registro() = di("registro: " + shell("logcat -d -s ActivityTaskManager ActivityStarter TileServices CustomTile QSTileHost").lines().filter { "filo" in it }.takeLast(10).joinToString(" | "))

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

    private fun indietro() { dita.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK); di("indietro") }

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

    /** Il tasto toccato col dito, come fa una persona: il comando `click-tile` salta la tendina. */
    private fun toccaIlTasto(): Boolean {
        shell("cmd statusbar expand-settings")
        if (!finche("il tasto si vede", 8_000) { nodo(SISTEMA) { it.text?.toString() == "Filo" } != null }) { foto("senza tasto"); return false }
        SystemClock.sleep(1_500)
        foto("tendina")
        tocca(dove(nodo(SISTEMA) { it.text?.toString() == "Filo" }!!))
        di("toccato")
        return true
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
        shell("cmd statusbar collapse")
        shell("cmd statusbar remove-tile $tasto")
        shell("cmd role remove-role-holder --user 0 $RUOLO ${app.packageName} 1")
        app.servizi.componenti.spegni(Componente.ASSISTENTE)
        shell("am force-stop $PROVA")
        FrasiAMeta(app).run { tutte.forEach(::togli) }
    }

    @Test
    fun tastoToccatoDaSbloccato() = racconta {
        val continua = dove(nodo(PROVA) { it.text?.toString() == "Continua" }!!)
        shell("cmd statusbar add-tile $tasto")
        SystemClock.sleep(1_500)
        if (!toccaIlTasto()) return@racconta
        finche("barra dal tasto", 10_000) { campo() != null }
        SystemClock.sleep(1_000)
        stato()
        foto("barra dal tasto")
        registro()
        tocca(continua)
        di("toccato fuori, su Continua")
        finche("di nuovo l'altra app", 8_000) { dita.rootInActiveWindow?.packageName == PROVA }
        SystemClock.sleep(800)
        stato()
        // Senza la barra lo stesso tocco si sente: dice che il punto era giusto.
        tocca(continua)
        SystemClock.sleep(800)
        stato()
    }

    @Test
    fun tastoToccatoDaBloccato() = racconta {
        shell("cmd statusbar add-tile $tasto")
        SystemClock.sleep(1_500)
        shell("locksettings set-pin 1379")
        shell("input keyevent KEYCODE_SLEEP")
        finche("bloccato") { blocco.isDeviceLocked }
        shell("input keyevent KEYCODE_WAKEUP")
        SystemClock.sleep(1_500)
        if (!toccaIlTasto()) return@racconta
        finche("barra dal tasto, bloccato", 10_000) { campo() != null }
        SystemClock.sleep(1_000)
        stato()
        foto("tasto da bloccato")
        registro()
    }

    @Test
    fun indietroDopoUnaRispostaLunga() = racconta {
        gesto()
        finche("barra") { campo() != null }
        val filo = app.servizi.filo
        runBlocking {
            val d = filo.aggiungi(CosaNelFilo.Domanda("spiegami tutto"))
            filo.aggiungi(CosaNelFilo.Risposta((1..60).joinToString("\n\n") { "Paragrafo $it" }, finita = true, domanda = d.id))
        }
        finche("il filo si apre") { app.servizi.navigazione.pila.value.size > 1 }
        SystemClock.sleep(3_000)
        stato()
        indietro()
        for (volta in 1..6) { SystemClock.sleep(700); stato() }
        foto("dopo un indietro")
        if (dita.rootInActiveWindow?.packageName != PROVA) { indietro(); SystemClock.sleep(2_000); stato() }
    }

    @Test
    fun indietroDopoUnaRispostaLungaSenzaTastiera() = racconta {
        gesto()
        finche("barra") { campo() != null }
        val filo = app.servizi.filo
        runBlocking {
            val d = filo.aggiungi(CosaNelFilo.Domanda("36 per 7,40"))
            filo.aggiungi(CosaNelFilo.Risposta("**226,44 €**\n\n266,40 meno il 15%", finita = true, domanda = d.id))
        }
        SystemClock.sleep(1_500)
        runBlocking {
            val d = filo.aggiungi(CosaNelFilo.Domanda("e adesso tutto"))
            filo.aggiungi(CosaNelFilo.Risposta((1..60).joinToString("\n\n") { "Paragrafo $it" }, finita = true, domanda = d.id))
        }
        finche("il filo si apre") { app.servizi.navigazione.pila.value.size > 1 }
        SystemClock.sleep(3_000)
        stato()
        shell("input keyevent KEYCODE_BACK")
        di("indietro coi tasti")
        for (volta in 1..6) { SystemClock.sleep(700); stato() }
    }
}
