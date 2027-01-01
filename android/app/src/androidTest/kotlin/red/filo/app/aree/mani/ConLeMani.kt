package red.filo.app.aree.mani

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Application
import android.app.UiAutomation
import android.content.ComponentName
import android.graphics.Rect
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import red.filo.app.comune.servizi

internal const val PROVA = "red.filo.prova"

/** Il permesso acceso e spento come lo fa Android, l'app di `android/prova`, e un dito vero (`input tap`). */
abstract class ConLeMani {
    protected val app: Application = ApplicationProvider.getApplicationContext()
    protected val servizi = app.servizi

    /** Senza, le prove spengono ogni altro servizio di accessibilità, e quello che si prova è uno. */
    protected val dita: UiAutomation = InstrumentationRegistry.getInstrumentation().getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
    private val servizio = ComponentName(app.packageName, ServizioMani::class.java.name).flattenToString()
    protected val motore get() = Mani.collegato.value!!

    /** Le app che Filo può usare, oltre a quella di prova. */
    protected open val altre = emptyList<String>()

    protected fun shell(comando: String): String = ParcelFileDescriptor.AutoCloseInputStream(dita.executeShellCommand(comando)).bufferedReader().use { it.readText() }

    protected fun finche(cosa: String, millis: Long = 20_000, vero: () -> Boolean) {
        val fine = SystemClock.uptimeMillis() + millis
        while (!vero()) {
            if (SystemClock.uptimeMillis() > fine) {
                val davanti = runCatching { dita.windows.map { f -> "${f.title} ${Rect().also(f::getBoundsInScreen)}: ${f.root?.let(::testi)}" } }.getOrNull()
                val diario = shell("logcat -d -t 400").lines().filter { "AndroidRuntime" in it || "ServizioMani" in it || "StrisciaSopra" in it }.takeLast(12)
                fail("mai successo: $cosa | stato: ${Mani.collegato.value?.stato?.value} | passi: ${Mani.collegato.value?.passi?.value} | davanti: $davanti | $diario".replace("\n", " ¶ "))
            }
            Thread.sleep(50)
        }
    }

    private fun testi(n: AccessibilityNodeInfo): List<String> = listOfNotNull(n.text?.toString()) + (0 until n.childCount).mapNotNull(n::getChild).flatMap(::testi)
    protected fun nodo(testo: String): AccessibilityNodeInfo? = dita.windows.firstNotNullOfOrNull { f -> f.root?.let { cerca(it) { n -> n.text?.toString() == testo } } }
    private fun cerca(n: AccessibilityNodeInfo, quale: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? =
        if (quale(n)) n else (0 until n.childCount).firstNotNullOfOrNull { i -> n.getChild(i)?.let { cerca(it, quale) } }

    /** Il dito di una persona: lo manda il sistema, non un'azione di accessibilità. */
    protected fun tocca(testo: String) {
        // Una risposta nasce grigia, contro i tocchi troppo svelti: lo dice il tasto, non la scritta che ci sta dentro.
        finche("si può toccare «$testo»") { nodo(testo)?.let { n -> generateSequence(n) { it.parent }.all { it.isEnabled } } == true }
        // Se copre l'elemento la striscia passa in basso: un dito vero arriva quando è già ferma.
        var dove = Rect()
        finche("«$testo» sta fermo") {
            val prima = Rect(dove)
            Thread.sleep(400)
            dove = Rect().also { nodo(testo)?.getBoundsInScreen(it) }
            !dove.isEmpty && dove == prima
        }
        shell("input tap ${dove.centerX()} ${dove.centerY()}")
    }

    /** Cosa è successo davvero nell'app finta. */
    protected fun successo() = dita.windows.firstNotNullOfOrNull { f -> f.root?.takeIf { it.packageName == PROVA }?.let { cerca(it) { n -> n.viewIdResourceName == "$PROVA:id/esito" } } }?.text?.toString()

    protected fun apri(schermata: String) {
        shell("am start -W -n $PROVA/.AttivitaDiProva --es schermata $schermata")
        finche("l'app finta davanti") { dita.rootInActiveWindow?.packageName == PROVA }
    }

    /** Android lo viene a sapere con calma, e fino ad allora accenderlo non ha effetto. */
    private fun inElenco() = app.getSystemService(AccessibilityManager::class.java).installedAccessibilityServiceList
        .any { ComponentName.unflattenFromString(it.id)?.flattenToString() == servizio }

    @Before
    fun accendi() {
        dita.serviceInfo = dita.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS }
        assertTrue("manca l'app finta", PROVA in shell("pm list packages $PROVA"))
        servizi.impostazioni.scrivi(Portineria.SCELTE, (altre + PROVA).joinToString(",", "{", "}") { "\"$it\":\"USA\"" })
        // La pagina di Android non si apre: il resto è quello che succede toccando la sua riga.
        InstrumentationRegistry.getInstrumentation().runOnMainSync { Accesso.accendi(servizi) {} }
        finche("la riga di Filo è nella pagina di Android") { inElenco() }
        shell("settings put secure enabled_accessibility_services $servizio")
        shell("settings put secure accessibility_enabled 1")
        finche("Android ha dato il permesso") { Mani.collegato.value != null }
    }

    @After
    fun spegni() {
        InstrumentationRegistry.getInstrumentation().runOnMainSync { Accesso.spegni(servizi) }
        shell("settings delete secure enabled_accessibility_services")
        finche("il permesso è tornato ad Android") { Mani.collegato.value == null && !inElenco() }
        (altre + PROVA).forEach { shell("am force-stop $it") }
        servizi.impostazioni.azzera(Portineria.SCELTE)
    }
}
