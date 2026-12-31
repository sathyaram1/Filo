package red.filo.app

import android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME
import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import androidx.core.content.edit
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.time.LocalDateTime
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.ascolto.ServizioAscolto
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.dati.Rimessa
import red.filo.app.aree.dati.Salvataggio
import red.filo.app.aree.dati.lavoriSuiDati
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.comune.Componente
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.servizi

/**
 * Una giornata con Filo casa del telefono, in due metà con un riavvio in mezzo. La lancia `scripts/lib/android-riavvio.mjs`,
 * che le dà il ruolo di casa e riavvia: da sola non parte. Si tocca ciò che si vede, senza i ganci delle prove di Compose.
 */
@RunWith(AndroidJUnit4::class)
class PercorsoSulTelefonoTest {
    private val strumenti = InstrumentationRegistry.getInstrumentation()
    private val dito = strumenti.uiAutomation
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = app.servizi
    private val ricordo = app.getSharedPreferences("percorso", Context.MODE_PRIVATE)
    private val copia = File(app.filesDir, "percorso.zip")
    private val risposte = mutableListOf<String>()

    private fun shell(comando: String) = ParcelFileDescriptor.AutoCloseInputStream(dito.executeShellCommand(comando)).bufferedReader().use { it.readText() }
    private fun misura(testo: String) = strumenti.sendStatus(0, Bundle().apply { putString("stream", "\nMISURA $testo\n") })

    private fun <T : Any> finche(cosa: String, millis: Long = 30_000, trova: () -> T?): T {
        val fine = SystemClock.uptimeMillis() + millis
        while (true) {
            trova()?.let { return it }
            if (SystemClock.uptimeMillis() > fine) {
                val rotture = shell("logcat -d -b crash").takeLast(1500)
                fail("mai successo: $cosa | davanti: ${dito.rootInActiveWindow?.packageName} ${tutti().mapNotNull { it.text ?: it.contentDescription }} | comandi: $risposte | $rotture".replace("\n", " ¶ "))
            }
            Thread.sleep(50)
        }
    }

    private fun tutti(da: AccessibilityNodeInfo? = dito.rootInActiveWindow): List<AccessibilityNodeInfo> =
        if (da == null) emptyList() else listOf(da) + (0 until da.childCount).flatMap { i -> da.getChild(i)?.let(::tutti).orEmpty() }

    private fun nodo(testo: String) = tutti().filter { it.isVisibleToUser && !it.isEditable && testo in it.text?.toString().orEmpty() }
        .run { find { it.text.toString() == testo } ?: firstOrNull() }
    private fun siLegge(testo: String) = finche("si legge «$testo»") { nodo(testo) }
    // Sulla casa è l'unico campo. Il suo nome Compose lo mette su un nodo figlio.
    private fun barra() = finche("la barra") { tutti().find { it.isEditable } }

    private fun AccessibilityNodeInfo.premi() =
        generateSequence(this) { it.parent }.firstOrNull { it.isClickable }?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true

    private fun tocca(testo: String) = finche("si tocca «$testo»") { nodo(testo)?.takeIf { it.premi() } }

    private fun scrivi(testo: String) {
        barra().premi()
        finche("scritto «$testo»") { true.takeIf { barra().performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, testo) }) } }
    }

    private fun tastoCasa() {
        dito.performGlobalAction(GLOBAL_ACTION_HOME)
        finche("la casa davanti") { true.takeIf { dito.rootInActiveWindow?.packageName == app.packageName } }
        barra()
    }

    /** Un gesto perso da un telefono finto lento si rifà, come farebbe una persona, e la misura lo dice. Il gesto lo prova IlFiloSulTelefonoTest. */
    private fun apriIlFiloELeggi(testo: String) {
        val (largo, alto) = app.resources.displayMetrics.run { widthPixels to heightPixels }
        var gesti = 0
        finche("aperto il filo si legge «$testo»") {
            gesti++
            shell("input swipe ${largo / 2} ${alto * 3 / 10} ${largo / 2} ${alto * 8 / 10} 300")
            val fine = SystemClock.uptimeMillis() + 5_000
            while (nodo(testo) == null && SystemClock.uptimeMillis() < fine) Thread.sleep(50)
            nodo(testo)
        }
        if (gesti > 1) misura("gesti per aprire il filo: $gesti")
    }

    private fun leQuattro() = finche("le quattro app") { Casa.stato(servizi).quattro.appAdesso().filterNotNull().map { it.nome }.takeIf { it.isNotEmpty() } }

    @Test
    fun primaDelRiavvio() {
        val inizio = SystemClock.uptimeMillis()
        val finestra = Finestra().also(app::registerActivityLifecycleCallbacks)

        tastoCasa()
        val quattro = leQuattro().onEach(::siLegge)

        val impostazioni = finche("l'elenco delle app") { servizi.app.tutte.value }.first { it.pacchetto == "com.android.settings" }
        scrivi(impostazioni.nome)
        tocca(impostazioni.nome)
        finche("${impostazioni.nome} davanti") { true.takeIf { dito.rootInActiveWindow?.packageName == impostazioni.pacchetto } }
        tastoCasa()
        finche("tornando a casa la barra è vuota") { true.takeIf { servizi.bozza.contenuto.value.testo.isEmpty() } }
        misuraITempi(finestra, impostazioni.pacchetto)

        // Come chi ha appena installato Filo: nessuna chiave, nessun gesto prima di chiedere.
        assertTrue("nessuno chiede una chiave", nodo("chiave") == null)
        scrivi("quanto dista la luna")
        tocca("Chiedi a Filo")
        siLegge(RISPOSTA_FINTA)
        tastoCasa()
        // Fra una finestra e l'altra Android per un istante non ne dà nessuna, e lì il filo sembrerebbe già chiuso.
        finche("la casa senza il filo") { tutti().filter { it.isVisibleToUser }.takeIf { si -> si.isNotEmpty() && si.none { RISPOSTA_FINTA in it.text?.toString().orEmpty() } } }
        apriIlFiloELeggi(RISPOSTA_FINTA)

        servizi.componenti.accendi(Componente.ASCOLTO)
        shell("cmd notification allow_listener ${ComponentName(app, ServizioAscolto::class.java).flattenToString()}")
        // Con adb da root il comando non ha un'app a cui dare la notifica, e la perde in silenzio.
        val daShell = if (shell("id -u").trim() == "0") "su shell " else ""
        var volte = 0
        finche("la notifica registrata") {
            // Quella mandata prima che Android agganci Filo si ritrova nella tendina; una sola basta.
            if (volte++ == 0) risposte += shell("${daShell}cmd notification post -t Prova percorso Arrivata").trim()
            registrate().takeIf { it > 0 }
        }
        siLegge("notific")

        servizi.lavoriSuiDati.salva(Uri.fromFile(copia))
        runBlocking { servizi.lavoriSuiDati.aspetta() }
        val salvata = servizi.lavoriSuiDati.salvataggio.value
        assertTrue((salvata as? Salvataggio.NonRiuscito)?.frase.orEmpty(), salvata is Salvataggio.Fatto)
        ricordo.edit(commit = true) { putString("quattro", quattro.joinToString("\n")) }
        // Suona mentre il telefono si riaccende: deve sentirsi prima del codice.
        shell("pm grant ${app.packageName} android.permission.POST_NOTIFICATIONS")
        val messo = runBlocking { promemoria("metti_promemoria").esegui(JSONObject().put("cosa", "Prova del riavvio").put("avviso", LocalDateTime.now().plusMinutes(2).toString().take(16)).put("impegno", LocalDateTime.now().plusMinutes(40).toString().take(16))) }
        assertTrue(messo.frase, messo is EsitoAzione.Fatta)
        misura("prima metà del percorso: ${(SystemClock.uptimeMillis() - inizio) / 1000} s")
    }

    @Test
    fun dopoIlRiavvio() {
        tastoCasa()
        // L'app aperta prima può averne sostituita una a schermo spento: le altre stanno dov'erano.
        val (prima, dopo) = ricordo.getString("quattro", null)!!.lines() to leQuattro()
        assertTrue("le quattro app di prima: $prima, adesso $dopo", dopo.size == prima.size && dopo.zip(prima).count { (a, b) -> a == b } >= prima.size - 1)
        assertTrue("la notifica di prima", registrate() > 0)
        finche("il promemoria suonato non si aspetta più") { true.takeIf { runBlocking { promemoria("elenca_promemoria").esegui(JSONObject()) }.frase == "Non ci sono promemoria" } }
        servizi.lavoriSuiDati.leggi(Uri.fromFile(copia))
        runBlocking { servizi.lavoriSuiDati.aspetta() }
        val letta = servizi.lavoriSuiDati.rimessa.value
        assertTrue("la copia non si rilegge: ${(letta as? Rimessa.Rifiutata)?.frase}", letta is Rimessa.DaConfermare)
        val manca = (letta as Rimessa.DaConfermare).anteprima.novita
        assertEquals("tutto ciò che era nella copia c'è ancora: ${manca.ilResto()}", 0L, manca.nuove)
        apriIlFiloELeggi(RISPOSTA_FINTA)
        tastoCasa()
        scrivi("e quanto dista il sole")
        tocca("Chiedi a Filo")
        finche("il posto c'è ancora, e risponde") { true.takeIf { tutti().count { RISPOSTA_FINTA in it.text?.toString().orEmpty() } > 1 } }
    }

    private fun promemoria(azione: String) = servizi.aree.azioni.first { it.nome == azione }

    private fun registrate() = runBlocking { servizi.archivio.notifiche().pagina(0, 1000) }.count { it.pacchetto == "com.android.shell" }

    private fun misuraITempi(finestra: Finestra, altra: String) {
        val casa = List(7) {
            shell("am start -W -a android.settings.SETTINGS")
            finche("un'altra app davanti") { true.takeIf { dito.rootInActiveWindow?.packageName == altra } }
            val via = SystemClock.uptimeMillis()
            finestra.aspetta { dito.performGlobalAction(GLOBAL_ACTION_HOME) } - via
        }
        misura("dal tasto casa alla casa disegnata: ${casa.sorted()[3]} ms di mezzo, $casa")
        barra().premi()
        val cercatore = servizi.aree.risultati as Cercatore
        val pronti = mutableListOf<Long>()
        val lettere = "whatsapp".indices.map { "whatsapp".take(it + 1) }.map { testo ->
            val via = SystemClock.uptimeMillis()
            servizi.bozza.scrivi(testo)
            while (cercatore.righe.value.contenuto.testo != testo) Thread.sleep(1)
            pronti += SystemClock.uptimeMillis() - via
            finestra.disegnata() - via
        }
        servizi.bozza.scrivi("")
        misura("da una lettera ai risultati disegnati: ${lettere.sorted()[4]} ms di mezzo, $lettere; trovati in $pronti")
        tastoCasa()
    }

    /** Quando ciò che c'è da vedere è arrivato allo schermo, non quando il codice ha finito. */
    private inner class Finestra : Application.ActivityLifecycleCallbacks {
        @Volatile private var attivita: Activity? = null
        private val comparsa = AtomicReference<CountDownLatch?>()
        @Volatile private var quando = 0L

        private fun Activity.alProssimoDisegno(fatto: () -> Unit) = window.decorView.run { viewTreeObserver.registerFrameCommitCallback(fatto); invalidate() }

        fun aspetta(fai: () -> Unit): Long {
            val attesa = CountDownLatch(1).also(comparsa::set)
            fai()
            assertTrue("la casa si disegna", attesa.await(20, TimeUnit.SECONDS))
            return quando
        }

        fun disegnata(): Long {
            val attesa = CountDownLatch(1).also(comparsa::set)
            // Un disegno che Android salta non avvisa nessuno: si chiede il prossimo.
            repeat(20) {
                strumenti.runOnMainSync { attivita!!.alProssimoDisegno(::segna) }
                if (attesa.await(1, TimeUnit.SECONDS)) return quando
            }
            throw AssertionError("la casa si disegna dopo una lettera")
        }

        /** Prende l'attesa e la toglie insieme: tolta dopo, sarebbe a volte quella del giro seguente. */
        private fun segna() {
            comparsa.getAndSet(null)?.run { quando = SystemClock.uptimeMillis(); countDown() }
        }

        override fun onActivityResumed(activity: Activity) {
            if (activity !is AttivitaPrincipale) return
            attivita = activity
            activity.alProssimoDisegno(::segna)
        }

        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
        override fun onActivityStarted(activity: Activity) {}
        override fun onActivityPaused(activity: Activity) {}
        override fun onActivityStopped(activity: Activity) {}
        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
        override fun onActivityDestroyed(activity: Activity) {}
    }
}
