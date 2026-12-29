package red.filo.app.aree.sopraleapp

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.KeyguardManager
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.Settings
import android.view.KeyEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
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

/** Il gesto dell'assistente con l'app di `android/prova` davanti: è Android a chiamare Filo, non la prova. */
@RunWith(AndroidJUnit4::class)
class BarraSopraSulTelefonoTest {
    private val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext
    private val dita = InstrumentationRegistry.getInstrumentation().uiAutomation
    private val blocco = app.getSystemService(KeyguardManager::class.java)

    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(dita.executeShellCommand(comando)).bufferedReader().use { it.readText() }

    private fun finche(cosa: String, ogni: Long = 50, vero: () -> Boolean) {
        val fine = SystemClock.uptimeMillis() + 20_000
        while (!vero()) {
            if (SystemClock.uptimeMillis() > fine) {
                foto("mai-successo")
                fail("mai successo: $cosa | davanti: ${dita.rootInActiveWindow?.let { "${it.packageName} ${testi(it)}" }} | ${shell("logcat -d -s ActivityTaskManager AndroidRuntime").lines().takeLast(10)}".replace("\n", " ¶ "))
            }
            SystemClock.sleep(ogni)
        }
    }

    private fun foto(nome: String): Bitmap? = dita.takeScreenshot()?.also { it.writeToTestStorage("sopra-$nome") }
    private fun testi(n: AccessibilityNodeInfo): List<String> = listOfNotNull(n.text?.toString()) + (0 until n.childCount).mapNotNull(n::getChild).flatMap(::testi)
    private fun cerca(n: AccessibilityNodeInfo, quale: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? =
        if (quale(n)) n else (0 until n.childCount).firstNotNullOfOrNull { i -> n.getChild(i)?.let { cerca(it, quale) } }

    private fun davanti(pacchetto: String) = dita.rootInActiveWindow?.takeIf { it.packageName == pacchetto }
    private fun nodo(pacchetto: String, quale: (AccessibilityNodeInfo) -> Boolean) = davanti(pacchetto)?.let { cerca(it, quale) }
    private fun campo() = nodo(app.packageName) { it.isEditable && it.isFocused }
    private fun tastiera() = dita.windows.any { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }

    /** Una mano ci mette di più: la tastiera passa a Filo un istante dopo che il campo c'è, e fin lì le lettere si perdono. */
    private fun scrivi(testo: String) {
        finche("la tastiera aperta") { tastiera() }
        SystemClock.sleep(1_000)
        shell("input text $testo")
        finche("la frase nella barra") { campo()?.text?.toString() == testo }
        assertTrue("la tastiera resta", tastiera())
    }

    private fun messaggio() = nodo(PROVA) { it.viewIdResourceName == "$PROVA:id/messaggio" }

    private fun tocca(n: AccessibilityNodeInfo) = Rect().also(n::getBoundsInScreen).let { shell("input tap ${it.centerX()} ${it.centerY()}") }

    /** Il tasto che Android dà all'assistente: ci arrivano anche la pressione lunga e l'angolo in basso. */
    private fun gesto() {
        val ora = SystemClock.uptimeMillis()
        for (cosa in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) dita.injectInputEvent(KeyEvent(ora, ora, cosa, KeyEvent.KEYCODE_ASSIST, 0), true)
    }

    @Before
    fun prepara() {
        dita.serviceInfo = dita.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS }
        app.servizi.componenti.accendi(Componente.ASSISTENTE)
        // L'uno in fondo dice ad Android di non chiudere Filo, che è anche chi prova.
        val detto = shell("cmd role add-role-holder --user 0 $RUOLO ${app.packageName} 1")
        finche("Filo è l'assistente: $detto") { app.packageName in Settings.Secure.getString(app.contentResolver, "assistant").orEmpty() }
        shell("am start -W -n $PROVA/.AttivitaDiProva --es schermata chat")
        finche("l'altra app davanti") { messaggio() != null }
    }

    @After
    fun rimetti() {
        shell("cmd role remove-role-holder --user 0 $RUOLO ${app.packageName} 1")
        app.servizi.componenti.spegni(Componente.ASSISTENTE)
        shell("am force-stop $PROVA")
        FrasiAMeta(app).run { tutte.filter { it.testo == "domani" }.forEach(::togli) }
    }

    @Test
    fun ilGestoApreLaBarraSopraLAltraAppEIndietroCiRiporta() {
        tocca(messaggio()!!)
        shell("input text arrivo")
        finche("la mezza risposta") { messaggio()?.text?.toString() == "arrivo" }
        val titolo = Rect().also(nodo(PROVA) { it.viewIdResourceName == "$PROVA:id/titolo" }!!::getBoundsInScreen)
        fun Bitmap.colTitolo() = IntArray(titolo.width() * titolo.height()).also { copy(Bitmap.Config.ARGB_8888, false).getPixels(it, 0, titolo.width(), titolo.left, titolo.top, titolo.width(), titolo.height()) }
        val prima = foto("prima")!!.colTitolo()

        val tempi = List(5) { volta ->
            val via = SystemClock.uptimeMillis()
            gesto()
            finche("la barra pronta a scrivere", ogni = 10) { campo() != null }
            val tempo = SystemClock.uptimeMillis() - via
            if (volta == 0) {
                // Una mano ci mette di più: la tastiera di là, già aperta, passa a Filo un istante dopo che il campo c'è.
                SystemClock.sleep(700)
                shell("input text domani")
                finche("la frase nella barra") { campo()?.text?.toString() == "domani" }
                finche("l'altra app si vede com'era") { foto("barra")!!.colTitolo().contentEquals(prima) }
            }
            // Il primo colpo chiude tutto, tastiera compresa.
            dita.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
            finche("di nuovo nell'altra app") { messaggio()?.text?.toString() == "arrivo" }
            tempo
        }
        assertEquals(listOf("domani"), FrasiAMeta(app).tutte.map { it.testo }.filter { it == "domani" })
        val diMezzo = tempi.sorted()[tempi.size / 2]
        // Il tempo sta nel nome: della corsa in GitHub si leggono solo i nomi. Il telefono finto è molto più lento di uno vero.
        foto("aperta-in-$diMezzo-ms-la-prima-in-${tempi.first()}")
        assertTrue("millisecondi: $tempi", diMezzo < 1_500)
    }

    @Test
    fun aTelefonoBloccatoChiedeLoSbloccoEPoiContinuaConLaFraseGiaScritta() {
        val frase = "riassumi-la-riunione-di-ieri"
        shell("locksettings set-pin 1379")
        try {
            shell("input keyevent KEYCODE_SLEEP")
            finche("il telefono bloccato") { blocco.isDeviceLocked }
            shell("input keyevent KEYCODE_WAKEUP")
            SystemClock.sleep(1_000)
            gesto()
            finche("la barra sopra il blocco") { campo() != null }
            assertTrue(blocco.isKeyguardLocked)
            shell("input text $frase")
            finche("la frase nella barra") { campo()?.text?.toString() == frase }
            foto("bloccato")
            tocca(nodo(app.packageName) { it.contentDescription?.toString() == "Invia" }!!)
            finche("chiede lo sblocco") { nodo(app.packageName) { it.text?.toString() == "Sblocca per continuare" } != null }
            assertTrue("niente parte prima", mandate(frase) == 0)
            tocca(nodo(app.packageName) { it.text?.toString() == "Sblocca per continuare" }!!)
            finche("Android chiede il PIN") { davanti(app.packageName) == null }
            // Il tastierino compare prima di ascoltare, e ciò che arriva intanto si perde: si riprova.
            finche("sbloccato", ogni = 3_000) { !blocco.isKeyguardLocked || false.also { digitaIlPin() } }
            finche("la frase parte da sola") { mandate(frase) == 1 }
            foto("sbloccato")
        } finally {
            shell("locksettings clear --old 1379")
            // Un telefono lasciato bloccato farebbe rosse le prove di dopo.
            for (volta in 1..20) {
                if (!blocco.isKeyguardLocked) break
                shell("input keyevent KEYCODE_WAKEUP")
                shell("wm dismiss-keyguard")
                SystemClock.sleep(500)
            }
        }
    }

    private fun digitaIlPin() {
        val tasti = "1379".map { cifra -> nodo("com.android.systemui") { it.viewIdResourceName?.endsWith("/key$cifra") == true } }
        if (null in tasti) shell("input text 1379") else tasti.forEach { tocca(it!!) }
        shell("input keyevent KEYCODE_ENTER")
    }

    private fun mandate(frase: String) = runBlocking { app.servizi.filo.flusso().first() }.count { (it.cosa as? CosaNelFilo.Domanda)?.testo == frase }
}
