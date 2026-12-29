package red.filo.app.esplora

import android.app.Activity
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Looper
import android.os.Process
import android.provider.Settings
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.work.Configuration
import androidx.work.Worker
import androidx.work.WorkerFactory
import androidx.work.WorkerParameters
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import kotlinx.coroutines.flow.MutableSharedFlow
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowToast
import org.robolectric.shadows.ShadowUsageStatsManager
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.AREE
import red.filo.app.aree.ascolto.Arrivata
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.chiedi.AreaChiedi
import red.filo.app.aree.chiedi.Attrezzi
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.chiedi.Cifra
import red.filo.app.aree.chiedi.ServerFinto
import red.filo.app.aree.chiedi.attrezziVeri
import red.filo.app.aree.ricerca.PROFILO_WHATSAPP
import red.filo.app.aree.ricerca.Rubrica
import red.filo.app.aree.ricerca.TelefonoDiProva
import red.filo.app.aree.ricerca.TelefonoInventato

/** L'app intera, com'è: di finto ci sono il telefono sotto e il servizio che risponde. Usa e getta. */
class FiloIntero : FiloApp() {
    internal val server = ServerFinto()
    val rete = MutableSharedFlow<Unit>()

    override val elenco = AREE.map { area ->
        if (area !== Chiedi) area else AreaChiedi { s ->
            val veri = attrezziVeri(s)
            Attrezzi(
                server.anthropic,
                object : Cifra {
                    override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                    override fun apri(chiuso: String) = chiuso.takeIf { it.startsWith("chiusa:") }?.removePrefix("chiusa:")?.reversed()
                },
                rete, {}, veri.avvisi, veri.davanti, veri.telefono, dormi = { kotlinx.coroutines.delay(minOf(it, 50)) },
            )
        }
    }

    override fun onCreate() {
        val fermo = object : WorkerFactory() {
            override fun createWorker(appContext: Context, workerClassName: String, workerParameters: WorkerParameters) =
                object : Worker(appContext, workerParameters) { override fun doWork() = Result.success() }
        }
        WorkManagerTestInitHelper.initializeTestWorkManager(this, Configuration.Builder().setExecutor(SynchronousExecutor()).setWorkerFactory(fermo).build())
        riempi()
        daiUso(false); daiNotifiche(false)
        super.onCreate()
    }

    private fun riempi() {
        val t = TelefonoDiProva(this)
        val vere = mapOf(
            "WhatsApp" to "com.whatsapp", "Telefono" to "finta.telefono", "Messaggi" to "finta.sms", "Fotocamera" to "finta.fotocamera", "Chrome" to "com.android.chrome",
            "Google Maps" to "com.google.android.apps.maps", "Orologio" to "finta.orologio",
        )
        (vere.keys + TelefonoInventato.app).distinct().take(60).forEach { t.installa(it, vere[it] ?: "finta." + it.lowercase().filter(Char::isLetterOrDigit)) }
        val pm = shadowOf(packageManager)
        fun risponde(pacchetto: String, filtro: IntentFilter) = pm.addIntentFilterForActivity(ComponentName(pacchetto, "$pacchetto.Principale"), filtro.apply { addCategory(Intent.CATEGORY_DEFAULT) })
        for (cosa in listOf("SET_TIMER", "SET_ALARM", "SHOW_TIMERS", "SHOW_ALARMS")) risponde("finta.orologio", IntentFilter("android.intent.action.$cosa"))
        risponde("com.whatsapp", IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("https"); addDataAuthority("wa.me", null); addDataAuthority("api.whatsapp.com", null) })
        risponde("finta.telefono", IntentFilter(Intent.ACTION_DIAL))
        risponde("finta.fotocamera", IntentFilter(android.provider.MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA))
        risponde("com.android.chrome", IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("https"); addCategory(Intent.CATEGORY_BROWSABLE) })
        org.robolectric.shadows.ShadowTelephony.ShadowSms.setDefaultSmsPackage("finta.sms")
        t.scorciatoia("com.whatsapp", "chat1", "Calcetto del giovedì", chat = true)
        t.scorciatoia("com.whatsapp", "chat2", "Giulia Bruni", chat = true)
        TelefonoInventato.persone.take(300).forEachIndexed { i, nome ->
            t.rubrica.aggiungi("k$i", nome, Rubrica.NUMERO to "+39 333 %07d".format(i), PROFILO_WHATSAPP to "39333%07d@s.whatsapp.net".format(i))
        }
        // Tre giorni di uso: di mattina WhatsApp e Chrome, di sera Spotify e Instagram.
        val uso = shadowOf(getSystemService(UsageStatsManager::class.java))
        val adesso = System.currentTimeMillis()
        val ore = listOf("com.whatsapp", "com.android.chrome", "com.whatsapp", "finta.instagram", "com.whatsapp", "finta.telegram", "com.android.chrome", "finta.instagram")
        for (giorno in 3 downTo 0) for ((n, p) in ore.withIndex()) {
            val quando = adesso - giorno * 86_400_000L - (ore.size - n) * 1_800_000L
            for ((tipo, dopo) in listOf(UsageEvents.Event.ACTIVITY_RESUMED to 0L, UsageEvents.Event.ACTIVITY_PAUSED to 240_000L))
                uso.addEvent(ShadowUsageStatsManager.EventBuilder.buildEvent().setPackage(p).setTimeStamp(quando + dopo).setEventType(tipo).build())
        }
    }

    fun copia(testo: String) = getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("", testo))
    fun daiUso(si: Boolean = true) = shadowOf(getSystemService(AppOpsManager::class.java)).setMode(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), packageName, if (si) AppOpsManager.MODE_ALLOWED else AppOpsManager.MODE_IGNORED)
    fun daiNotifiche(si: Boolean = true) = Settings.Secure.putString(contentResolver, "enabled_notification_listeners", if (si) "$packageName/red.filo.app.aree.ascolto.ServizioAscolto" else "")

    /** Tre giorni di notifiche, 90 al giorno. */
    suspend fun notifiche() {
        val r = Ascolto.registro(servizi)
        r.aggancia(emptyList())
        val adesso = System.currentTimeMillis()
        val gruppi = TelefonoInventato.chat
        for (n in 0 until 270) {
            val quando = adesso - (270 - n) * 900_000L
            val a = when (n % 9) {
                0 -> Arrivata("n$n", "finta.poste", "Poste Italiane", titolo = "Pacco in arrivo", testo = "Il pacco $n arriva oggi", quando = quando, suonata = true)
                1 -> Arrivata("n$n", "finta.intesasanpaolo", "Intesa Sanpaolo", titolo = "Pagamento", testo = "Hai pagato 12,30 €", quando = quando, suonata = true)
                2 -> Arrivata("n$n", "finta.sms", "Messaggi", mittente = "Google", titolo = "Google", testo = "Il tuo codice è 482913", quando = quando, suonata = true)
                else -> Arrivata("n$n", "com.whatsapp", "WhatsApp", conversazione = gruppi[n % 11], mittente = TelefonoInventato.persone[n % 40], titolo = gruppi[n % 11], testo = "Messaggio $n: ci vediamo alle ${n % 24}?", quando = quando, suonata = true)
            }
            r.arriva(null, 5, true) { a }
        }
        r.finito()
    }
}

typealias Regola = AndroidComposeTestRule<*, AttivitaPrincipale>

/** Il dito e gli occhi. */
class Dito(val s: Regola) {
    val app get() = s.activity.application as FiloIntero
    val servizi get() = app.servizi

    fun gira(ms: Long = 1_500) {
        val fine = System.nanoTime() + ms * 1_000_000
        while (System.nanoTime() < fine) { shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(15)); s.mainClock.advanceTimeBy(16); s.waitForIdle(); Thread.sleep(10) }
    }

    fun guarda(titolo: String) {
        gira(600)
        val righe = StringBuilder("\n=== $titolo   [${servizi.navigazione.pila.value.joinToString(" > ")}]\n")
        fun giu(n: SemanticsNode, p: Int) {
            val c = n.config
            val testo = (c.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } + listOfNotNull(c.getOrNull(SemanticsProperties.EditableText)?.text?.let { "[$it]" }) +
                c.getOrNull(SemanticsProperties.ContentDescription).orEmpty().map { "<$it>" }).joinToString(" | ").replace("\n", " / ")
            val segni = listOfNotNull(
                "T".takeIf { SemanticsActions.OnClick in c }, "P".takeIf { SemanticsActions.OnLongClick in c }, "ACCESA".takeIf { c.getOrNull(SemanticsProperties.Selected) == true },
                "FUOCO".takeIf { c.getOrNull(SemanticsProperties.Focused) == true }, c.getOrNull(SemanticsActions.CustomActions)?.map { it.label }?.filterNot { "Scambia" in it || it.startsWith("Apri") }?.joinToString()?.ifEmpty { null }, c.getOrNull(SemanticsProperties.PaneTitle)?.let { "PANNELLO $it" },
            )
            val b = n.boundsInRoot
            if (testo.isNotEmpty() || segni.isNotEmpty()) righe.append("  ${"%4.0f-%4.0f".format(b.top, b.bottom)} ${"%3.0f-%3.0f".format(b.left, b.right)} ${segni.joinToString(",")}  $testo\n")
            n.children.forEach { giu(it, p + 1) }
        }
        s.onAllNodes(isRoot()).fetchSemanticsNodes().forEach { giu(it, 0) }
        generateSequence { shadowOf(app).nextStartedActivity }.forEach { righe.append("  -> aperta ${it.toUri(0)}\n") }
        generateSequence { shadowOf(s.activity).nextStartedActivityForResult?.intent }.forEach { righe.append("  -> chiesta ${it.toUri(0)}\n"); ultima = it }
        ShadowToast.getTextOfLatestToast()?.let { righe.append("  -> detto $it\n") }
        ShadowToast.reset()
        println(righe)
    }

    var ultima: Intent? = null

    /** Android torna dalla sua pagina. */
    fun torna() {
        val chiesta = ultima ?: shadowOf(s.activity).nextStartedActivityForResult?.intent
        ultima = null
        if (chiesta != null) s.runOnUiThread { shadowOf(s.activity).receiveResult(chiesta, Activity.RESULT_CANCELED, null) }
        esci(); rientra()
    }

    fun esci() { s.activityRule().scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED); gira(300) }
    fun rientra() { s.activityRule().scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED); gira(300) }
    private fun Regola.activityRule() = activityRule as androidx.test.ext.junit.rules.ActivityScenarioRule<*>

    private fun nodo(testo: String) = s.onAllNodesWithText(testo, substring = true).onLast()
    fun prova(cosa: String, fa: () -> Unit) = try { fa(); gira(400) } catch (e: Throwable) { println("!!! $cosa: ${e.message?.lines()?.take(6)?.joinToString(" / ")}") }
    fun tocca(testo: String) = prova("tocca $testo") { nodo(testo).performClick() }
    fun premi(testo: String) = prova("premi $testo") { nodo(testo).performTouchInput { longClick() } }
    fun viaDi(testo: String) = prova("via $testo") { nodo(testo).performTouchInput { swipeRight() } }
    fun barra() = s.onAllNodes(hasSetTextAction()).onFirst()
    fun toccaBarra() = prova("barra") { if (barra().fetchSemanticsNode().config.getOrNull(SemanticsProperties.Focused) != true) barra().performClick() }
    fun porta(testo: String) = prova("porta a $testo") { with(nodo(testo)) { with(androidx.compose.ui.test.junit4.v2.createComposeRule()) { }; performScrollTo() } }
    fun vai(testo: String) = prova("vai a $testo") { s.onAllNodes(androidx.compose.ui.test.hasScrollToNodeAction()).onLast().performScrollToNode(hasText(testo, substring = true)) }
    fun scrivi(testo: String) = prova("scrivi $testo") { if (barra().fetchSemanticsNode().config.getOrNull(SemanticsProperties.Focused) != true) barra().performClick(); barra().performTextReplacement(testo) }
    fun indietro() = prova("indietro") { s.runOnUiThread { s.activity.onBackPressedDispatcher.onBackPressed() } }
    /** Il tasto casa del telefono, dopo essere stati in un'altra app o in Filo stesso. */
    fun casa() = prova("casa") {
        s.runOnUiThread { androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(s.activity, Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)) }
    }
    fun invia() = prova("invio") { barra().performImeAction() }
    fun scorri(da: Float, a: Float) = prova("scorri") {
        s.onAllNodes(isRoot()).onFirst().performTouchInput { down(androidx.compose.ui.geometry.Offset(centerX, height * da)); repeat(20) { moveBy(androidx.compose.ui.geometry.Offset(0f, height * (a - da) / 20f), 16) }; up() }
    }
    fun trascina(testo: String, x: Float, y: Float, lascia: Boolean = true) = prova("trascina $testo") {
        val da = nodo(testo).fetchSemanticsNode().boundsInRoot.center
        s.onAllNodes(isRoot()).onFirst().performTouchInput {
            down(da); advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
            repeat(20) { moveBy((androidx.compose.ui.geometry.Offset(x, y) - da) / 20f, 16) }
            if (lascia) up()
        }
    }
    fun premiIlVuoto() = prova("vuoto") { s.onAllNodes(isRoot()).onFirst().performTouchInput { longClick(androidx.compose.ui.geometry.Offset(200f, 250f)) } }
    fun lascia() = prova("lascia") { s.onAllNodes(isRoot()).onFirst().performTouchInput { up() } }

    /** La risposta alla domanda di Android su un permesso. */
    fun rispondi(si: Boolean) = prova("permesso") {
        val chiesto = shadowOf(s.activity).lastRequestedPermission
        println("  chiesto a Android: ${chiesto?.requestedPermissions?.toList()}")
        if (si) shadowOf(app).grantPermissions(*chiesto.requestedPermissions) else shadowOf(app).denyPermissions(*chiesto.requestedPermissions)
        s.runOnUiThread { s.activity.onRequestPermissionsResult(chiesto.requestCode, chiesto.requestedPermissions, IntArray(chiesto.requestedPermissions.size) { if (si) 0 else -1 }) }
    }
    fun ce(testo: String) = s.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().isNotEmpty()
    fun aspetta(testo: String) = prova("aspetta $testo") { s.waitUntil(testo, 10_000) { ce(testo) } }
}
