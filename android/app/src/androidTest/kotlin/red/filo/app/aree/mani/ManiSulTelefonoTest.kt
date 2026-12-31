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
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.servizi

private const val PROVA = "red.filo.prova"

/** Le altre app vere: accendi, leggi, scrivi, conferma, ferma, su quella di `android/prova`. Il dito è quello di `input tap`. */
@RunWith(AndroidJUnit4::class)
class ManiSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi

    /** Senza, le prove spengono ogni altro servizio di accessibilità, e quello che si prova è uno. */
    private val dita: UiAutomation = InstrumentationRegistry.getInstrumentation().getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
    private val servizio = ComponentName(app.packageName, ServizioMani::class.java.name).flattenToString()
    private val ambito = CoroutineScope(Dispatchers.Default + Job())
    private val motore get() = Mani.collegato.value!!

    private fun shell(comando: String): String = ParcelFileDescriptor.AutoCloseInputStream(dita.executeShellCommand(comando)).bufferedReader().use { it.readText() }

    private fun finche(cosa: String, millis: Long = 20_000, vero: () -> Boolean) {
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
    private fun nodo(testo: String): AccessibilityNodeInfo? = dita.windows.firstNotNullOfOrNull { f -> f.root?.let { cerca(it) { n -> n.text?.toString() == testo } } }
    private fun cerca(n: AccessibilityNodeInfo, quale: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? =
        if (quale(n)) n else (0 until n.childCount).firstNotNullOfOrNull { i -> n.getChild(i)?.let { cerca(it, quale) } }

    /** Il dito di una persona: lo manda il sistema, non un'azione di accessibilità. */
    private fun tocca(testo: String) {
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
    private fun successo() = dita.windows.firstNotNullOfOrNull { f -> f.root?.takeIf { it.packageName == PROVA }?.let { cerca(it) { n -> n.viewIdResourceName == "$PROVA:id/esito" } } }?.text?.toString()

    private fun apri(schermata: String) {
        shell("am start -W -n $PROVA/.AttivitaDiProva --es schermata $schermata")
        finche("l'app finta davanti") { dita.rootInActiveWindow?.packageName == PROVA }
    }

    private fun <T : Any> compito(guida: suspend Compito.() -> T): Deferred<T?> = ambito.async { motore.compito("Prova", guida = guida) }
    private fun <T> Deferred<T>.esito(): T {
        finche("il compito finisce") { isCompleted }
        return runBlocking { await() }
    }
    private suspend fun Compito.elemento(quale: (Elemento) -> Boolean) = leggi().schermo!!.elementi.first(quale)

    /** Android lo viene a sapere con calma, e fino ad allora accenderlo non ha effetto. */
    private fun inElenco() = app.getSystemService(AccessibilityManager::class.java).installedAccessibilityServiceList
        .any { ComponentName.unflattenFromString(it.id)?.flattenToString() == servizio }

    @Before
    fun accendi() {
        dita.serviceInfo = dita.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS }
        assertTrue("manca l'app finta", PROVA in shell("pm list packages $PROVA"))
        servizi.impostazioni.scrivi(Portineria.SCELTE, """{"$PROVA":"USA"}""")
        // La pagina di Android non si apre: il resto è quello che succede toccando la sua riga.
        InstrumentationRegistry.getInstrumentation().runOnMainSync { Accesso.accendi(servizi) {} }
        finche("la riga di Filo è nella pagina di Android") { inElenco() }
        shell("settings put secure enabled_accessibility_services $servizio")
        shell("settings put secure accessibility_enabled 1")
        finche("Android ha dato il permesso") { Mani.collegato.value != null }
    }

    @After
    fun spegni() {
        ambito.cancel()
        InstrumentationRegistry.getInstrumentation().runOnMainSync { Accesso.spegni(servizi) }
        shell("settings delete secure enabled_accessibility_services")
        finche("il permesso è tornato ad Android") { Mani.collegato.value == null && !inElenco() }
        shell("am force-stop $PROVA")
        servizi.impostazioni.azzera(Portineria.SCELTE)
    }

    @Test
    fun leggeScriveEChiedePrimaDiMandare() {
        apri("chat")
        val mandato = compito {
            val letto = leggi().schermo!!
            check(letto.titolo == "Giulia Bruni") { "$letto" }
            scrivi(letto.elementi.first { it.ruolo == Ruolo.CAMPO }, "arrivo alle 9")
            tocca(elemento { it.nome == "Invia" })
        }
        finche("la striscia chiede se scrivere") { motore.stato.value is Stato.Domanda }
        Thread.sleep(Motore.SVELTO)
        tocca("Va bene")
        finche("la conferma dice a chi") { (motore.stato.value as? Stato.Domanda)?.richiesta?.aChi == "a Giulia Bruni" }
        assertEquals("Niente", successo())

        // Un programma che prova a premerla da sé non ci riesce: non c'è niente da premere.
        finche("la conferma è disegnata") { nodo("Manda a Giulia Bruni") != null }
        val conferma = nodo("Manda a Giulia Bruni")!!
        assertFalse(conferma.isClickable)
        conferma.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        Thread.sleep(Motore.SVELTO + 200)
        assertEquals("Niente", successo())

        tocca("Manda a Giulia Bruni")
        assertEquals(Esito.FATTO, mandato.esito()!!.esito)
        finche("mandato una volta") { successo() == "Mandato: arrivo alle 9" }
    }

    @Test
    fun fermaEUnDitoSulloSchermoFermano() {
        apri("elenco")
        fun scorriSempre() = compito {
            while (true) scorri(elemento { it.ruolo == Ruolo.ELENCO }, avanti = motore.passi.value.size % 2 == 0)
            @Suppress("UNREACHABLE_CODE") Unit
        }
        val primo = scorriSempre()
        finche("scorre da solo") { motore.passi.value.size >= 3 }
        val dove = Rect().also(nodo("Ferma")!!::getBoundsInScreen)
        val prima = SystemClock.uptimeMillis()
        shell("input tap ${dove.centerX()} ${dove.centerY()}")
        finche("fermato", 2_000) { motore.stato.value is Stato.Finito }
        val tempo = SystemClock.uptimeMillis() - prima
        val passi = motore.passi.value.size
        assertNull(primo.esito())
        Thread.sleep(700)
        assertEquals("nessun altro gesto", passi, motore.passi.value.size)
        // Dentro c'è anche il comando della prova, che da solo prende qualche decimo.
        assertTrue("$tempo ms", tempo < 1_500)

        val secondo = scorriSempre()
        finche("riparte") { motore.passi.value.size >= 2 }
        shell("input tap 500 1500")
        finche("il dito sull'app lo mette in pausa") { (motore.stato.value as? Stato.Pausa)?.perche == Interruzione.TOCCO.frase }
        val fermi = motore.passi.value.size
        Thread.sleep(700)
        assertEquals(fermi, motore.passi.value.size)
        motore.ferma()
        assertNull(secondo.esito())
    }

    @Test
    fun ilResoContoDeiCampiSegretiEDelleSchermateProtette() {
        apri("password")
        val segreti = compito { leggi() }.esito()!!.schermo!!
        assertFalse("$segreti", "girasole7" in "$segreti" || "482913" in "$segreti")
        assertEquals(listOf(Segreto.PASSWORD, Segreto.CODICE), segreti.elementi.mapNotNull { it.segreto })

        apri("protetta")
        assertEquals(Esito.PROTETTA, compito { leggi() }.esito()!!.esito)

        // Android la mette davanti da sé: le impostazioni non si leggono.
        shell("am start -W -a android.settings.SETTINGS")
        finche("le impostazioni davanti") { dita.rootInActiveWindow?.packageName == "com.android.settings" }
        assertEquals(Esito.APP_VIETATA, compito { leggi() }.esito()!!.esito)
    }

    @Test
    fun ilPulsanteCheCambiaQuelloSenzaNomeEIlPagamento() {
        apri("cambia")
        val cambiato = compito {
            val e = elemento { it.nome == "Apri il calendario" }
            // La domanda si vede subito; intanto l'app cambia il pulsante.
            tocca(e)
        }
        finche("chiede") { motore.stato.value is Stato.Domanda }
        finche("il pulsante è un altro") { nodo("Apri la rubrica") != null }
        motore.rispondi(motore.stato.value, true)
        finche("non tocca quello di adesso") { cambiato.isCompleted || motore.stato.value is Stato.Domanda }
        motore.ferma()
        assertFalse(successo(), successo() == "Toccato: Apri la rubrica")

        apri("muto")
        val muto = compito { tocca(elemento { it.nome == null && it.ruolo == Ruolo.PULSANTE }) }
        finche("chiede la conferma più forte") { (motore.stato.value as? Stato.Domanda)?.richiesta?.forte == true }
        motore.ferma()
        assertNull(muto.esito())

        apri("pagamento")
        val paga = compito { tocca(elemento { it.nome == "Continua" }) }
        finche("«Continua» alla cassa paga") { (motore.stato.value as? Stato.Domanda)?.richiesta?.tasto == "Paga 23,90 €" }
        tocca("No")
        assertEquals(Esito.RIFIUTATO, paga.esito()!!.esito)
        assertEquals("Niente", successo())
    }

    @Test
    fun loSchermoSpentoLoFerma() {
        apri("elenco")
        val lavoro = compito { while (true) { leggi(); kotlinx.coroutines.delay(200) }; @Suppress("UNREACHABLE_CODE") Unit }
        finche("lavora") { motore.stato.value == Stato.Lavora("Prova delle mani") }
        try {
            shell("input keyevent KEYCODE_SLEEP")
            finche("in pausa") { (motore.stato.value as? Stato.Pausa)?.perche == Interruzione.SCHERMO.frase }
        } finally {
            shell("input keyevent KEYCODE_WAKEUP")
            shell("wm dismiss-keyguard")
        }
        motore.ferma()
        assertNull(lavoro.esito())
    }
}
