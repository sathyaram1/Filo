package red.filo.app.aree.sopraleapp

import android.app.Application
import android.app.KeyguardManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.provider.AlarmClock
import android.view.KeyEvent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.SemanticsMatcher
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers
import red.filo.app.FiloApp
import red.filo.app.aree.AREE
import red.filo.app.aree.azioni.Azioni
import red.filo.app.aree.azioni.filtro
import red.filo.app.aree.azioni.installa
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio

private object Risponde : Area {
    override val nome = "risponde"
    var n = 0
    override fun domande(servizi: Servizi) = object : Domande {
        override suspend fun manda(contenuto: Bozza.Contenuto) {
            val d = servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati))
            servizi.filo.aggiungi(CosaNelFilo.Risposta("Risposta ${++n} a ${contenuto.testo} con ${contenuto.allegati}", finita = true, domanda = d.id))
        }
    }
}

class SondaApp : FiloApp() {
    override val elenco = AREE.map { if (it === SopraLeApp || it === Ricerca || it === Azioni) it else if (it === Chiedi) Risponde else it.senzaAvvio() }
}

/** Con chi risponde davvero, senza chiave e senza rete. */
class SondaVera : FiloApp() {
    override val elenco = AREE.map { if (it === SopraLeApp || it === Ricerca || it === Azioni || it === Chiedi) it else it.senzaAvvio() }
}

@RunWith(AndroidJUnit4::class)
@Config(application = SondaApp::class, qualifiers = "w411dp-h891dp-mdpi")
class SondaTest {
    @get:Rule
    val schermo = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi
    private val blocco get() = shadowOf(app.getSystemService(KeyguardManager::class.java))
    private val frasi get() = FrasiAMeta(app).tutte.map { it.testo }
    private val campo get() = schermo.onNode(hasSetTextAction())
    private fun nelFilo() = runBlocking { servizi.filo.flusso().first() }.map { it.cosa }

    @After
    fun ferma() = (app as FiloApp).ferma()

    private fun di(cosa: Any?) = println("SONDA> $cosa")

    private fun chiama(prova: (AttivitaSopra, ActivityController<AttivitaSopra>) -> Unit) {
        val finestra = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).create()
        val aperta = !finestra.get().isFinishing
        if (aperta) finestra.start().postCreate(null).resume().visible().topActivityResumed(true).windowFocusChanged(true)
        try {
            schermo.waitForIdle()
            prova(finestra.get(), finestra)
        } finally {
            if (aperta) finestra.pause().stop()
            finestra.destroy()
        }
    }

    private fun righe(cosa: String) {
        schermo.waitForIdle()
        val tutte = schermo.onAllNodes(SemanticsMatcher("testi") { it.config.getOrNull(SemanticsProperties.Text) != null || it.config.getOrNull(SemanticsProperties.EditableText) != null }, useUnmergedTree = false)
            .fetchSemanticsNodes().map { n -> (n.config.getOrNull(SemanticsProperties.EditableText)?.let { "[campo: ${it.text}]" } ?: "") + (n.config.getOrNull(SemanticsProperties.Text)?.joinToString("|") ?: "") }
        di("$cosa: $tutte")
    }

    private fun manda(testo: String) {
        campo.performTextInput(testo)
        schermo.waitForIdle()
        schermo.onNodeWithContentDescription("Invia").performClick()
        attesa()
    }

    private fun attesa(ms: Long = 700) { val f = System.currentTimeMillis() + ms; while (System.currentTimeMillis() < f) { schermo.waitForIdle(); Thread.sleep(40) } }

    private fun indietro(sua: AttivitaSopra) = schermo.runOnUiThread {
        for (cosa in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) sua.window.decorView.dispatchKeyEventPreIme(KeyEvent(cosa, KeyEvent.KEYCODE_BACK))
    }

    private fun orologio() = app.installa("Orologio", "prova.orologio", filtro(AlarmClock.ACTION_SET_TIMER), filtro(AlarmClock.ACTION_SET_ALARM), filtro(AlarmClock.ACTION_SHOW_ALARMS), filtro(AlarmClock.ACTION_SHOW_TIMERS))

    @Test
    fun bloccato() {
        orologio()
        FrasiAMeta(app).lascia(Bozza.Contenuto("scrivi a Marta che"), lettere = false)
        blocco.setKeyguardLocked(true)
        chiama { sua, _ ->
            righe("bloccato, appena aperto")
            for (frase in listOf(
                "timer 12 min", "Timer di dodici minuti", "metti un timer di 12 minuti", "mi metti un timer da 12 minuti?", "imposta timer 12 minuti per le uova", "timer 12 minuti Marco Rossi",
                "sveglia alle 7", "svegliami domani alle 6:30", "sveglia alle 7 dal lunedì al venerdì", "metti una sveglia tra 20 minuti",
                "accendi la torcia", "torcia", "spegni la torcia", "accendi la luce", "tocia",
                "cancella la sveglia delle 7", "spegni la sveglia", "ferma il timer", "che timer ho", "sposta la sveglia alle 8", "sveglie", "timer", "apri orologio",
                "timer 12 minuti, poi leggimi i messaggi", "timer 25 ore", "sveglia tra tre giorni alle 7", "",
            )) {
                schermo.runOnIdle { bozzaBloccata(sua).scrivi("") }
                generateSequence { shadowOf(app).nextStartedActivity }.toList()
                if (frase.isEmpty()) continue
                manda(frase)
                righe("«$frase»")
                di("   partiti: ${generateSequence { shadowOf(app).nextStartedActivity }.toList().map { "${it.action} ${it.extras?.apply { size() }}" }} filo=${nelFilo().size}")
            }
        }
        di("filo: ${nelFilo().takeLast(4)}")
        di("frasi: $frasi")
    }

    private fun bozzaBloccata(sua: AttivitaSopra) = (AttivitaSopra::class.java.getDeclaredMethod("getSessione").apply { isAccessible = true }.invoke(sua) as Sessione).daBloccato!!.bozza

    @Test
    fun torciaConSpegniEAnnullo() {
        blocco.setKeyguardLocked(true)
        val foto = app.getSystemService(android.hardware.camera2.CameraManager::class.java)
        val qualita = org.robolectric.shadows.ShadowCameraCharacteristics.newCameraCharacteristics()
        shadowOf(qualita).set(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE, true)
        shadowOf(foto).addCamera("0", qualita)
        chiama { _, _ ->
            manda("torcia")
            righe("torcia")
            di("accesa: ${shadowOf(foto).getTorchMode("0")}")
            if (schermo.onAllNodesWithText("Spegni").fetchSemanticsNodes().isNotEmpty()) schermo.onNodeWithText("Spegni").performClick()
            attesa()
            righe("dopo Spegni")
            di("accesa: ${shadowOf(foto).getTorchMode("0")}")
        }
        di("filo: ${nelFilo()}")
    }

    @Test
    fun sbloccoAnnullato() {
        blocco.setKeyguardLocked(true)
        chiama { sua, _ ->
            manda("scrivi a Marta che arrivo")
            righe("chiede")
            schermo.onNodeWithText("Sblocca per continuare").performClick()
            schermo.runOnUiThread { ReflectionHelpers.getField<KeyguardManager.KeyguardDismissCallback?>(blocco, "callback")?.onDismissCancelled(); sua.onWindowFocusChanged(true) }
            attesa(200)
            righe("sblocco annullato")
            schermo.runOnUiThread { blocco.setKeyguardLocked(false); sua.onWindowFocusChanged(true) }
            attesa()
            righe("sbloccato poi, senza chiederlo")
            di("filo ${nelFilo()}")
        }
        blocco.setKeyguardLocked(false)
        di("frasi: $frasi")
        chiama { _, _ -> righe("prossima apertura") }
    }

    @Test
    fun risultatiERisposta() {
        app.installa("WhatsApp", "com.whatsapp", filtro(Intent.ACTION_VIEW, "whatsapp"), filtro(Intent.ACTION_SEND, tipo = "text/plain"))
        attesa(2_500)
        chiama { sua, _ ->
            righe("aperta vuota")
            campo.performTextInput("assistente"); attesa(); righe("assistente")
            campo.performTextClearance(); campo.performTextInput("tendina"); attesa(); righe("tendina")
            campo.performTextClearance(); campo.performTextInput("whats"); attesa(); righe("whats")
            schermo.onAllNodesWithText("WhatsApp", substring = true).fetchSemanticsNodes().size.let { di("righe WhatsApp: $it") }
            schermo.onNodeWithContentDescription("Invia").performClick(); attesa()
            di("si apre: ${generateSequence { shadowOf(app).nextStartedActivity }.toList()} finita=${sua.isFinishing}")
        }
        di("frasi dopo aver aperto un'app: $frasi bozza=${servizi.bozza.contenuto.value} pila=${servizi.navigazione.pila.value}")
        chiama { sua, controllo ->
            manda("quanto fa sette per otto nella vita")
            righe("prima risposta")
            campo.performTextInput("e se"); attesa(); righe("scrivendo la seconda")
            controllo.configurationChange(android.content.res.Configuration(sua.resources.configuration).apply { orientation = 2 })
            attesa(); righe("girato")
            campo.performTextClearance(); attesa(); righe("svuotata")
            manda("e per nove invece quanto verrebbe")
            righe("seconda risposta")
            schermo.onAllNodesWithText("Risposta", substring = true).fetchSemanticsNodes().let { di("risposte: ${it.size}") }
            schermo.onNodeWithText("Risposta", substring = true).performTouchInput { longClick() }
            attesa(); righe("menu della risposta")
            schermo.onNodeWithText("Togli dal filo", substring = true).performClick(); attesa(); righe("tolta")
            if (schermo.onAllNodesWithText("Rimetti", substring = true).fetchSemanticsNodes().isNotEmpty()) { schermo.onNodeWithText("Rimetti", substring = true).performClick(); attesa(); righe("rimessa") }
            indietro(sua)
            di("chiusa ${sua.isFinishing}")
        }
        chiama { _, _ -> righe("riaperta: niente risposta di prima?") }
    }

    @Test
    fun copiatoLungoPremuto() {
        val appunti = app.getSystemService(ClipboardManager::class.java)
        fun copia(testo: String, fa: Long = 0) {
            appunti.setPrimaryClip(ClipData.newPlainText("", testo))
            ReflectionHelpers.callInstanceMethod<Unit>(appunti.primaryClipDescription!!, "setTimestamp", ReflectionHelpers.ClassParameter.from(Long::class.javaPrimitiveType, System.currentTimeMillis() - fa))
        }
        copia("vecchio", 130_000)
        chiama { _, _ -> righe("copiato da più di due minuti") }
        copia("36 pezzi a 7,40")
        repeat(3) { volta ->
            chiama { sua, _ ->
                righe("copiato, apertura ${volta + 1}")
                if (volta == 0) {
                    campo.performTextInput("ciao"); attesa(200); righe("scritto")
                    campo.performTextClearance(); attesa(200); righe("cancellato")
                    campo.performTouchInput { longClick() }; attesa(); righe("pressione lunga sulla barra")
                }
                indietro(sua)
            }
        }
        copia("https://esempio.it/a")
        chiama { _, _ ->
            schermo.onNodeWithText("Incolla e chiedi").performClick(); attesa(); righe("incollato un link")
            manda("cosa dice")
            righe("chiesto col link")
        }
        copia("solo testo")
        chiama { _, _ ->
            schermo.onNodeWithText("Incolla e chiedi").performClick(); attesa()
            schermo.onNodeWithContentDescription("Invia").performClick(); attesa(); righe("mandato solo l'incollato")
        }
    }

    @Test
    fun trascinato() {
        val metodi = android.view.DragEvent::class.java.declaredMethods.filter { it.name == "obtain" }
        di("obtain: $metodi")
        chiama { sua, _ ->
            fun evento(azione: Int, dati: ClipData?): android.view.DragEvent {
                val quale = metodi.maxBy { it.parameterCount }.apply { isAccessible = true }
                var interi = 0
                val valori = quale.parameterTypes.map { t ->
                    when (t) {
                        Int::class.javaPrimitiveType -> if (interi++ == 0) azione else 0
                        Float::class.javaPrimitiveType -> 200f
                        Boolean::class.javaPrimitiveType -> false
                        android.content.ClipDescription::class.java -> (dati ?: ClipData.newPlainText("", "x")).description
                        ClipData::class.java -> dati
                        else -> null
                    }
                }
                return quale.invoke(null, *valori.toTypedArray()) as android.view.DragEvent
            }
            for ((nome, dati) in listOf("testo" to ClipData.newPlainText("", "36 pezzi"), "link" to ClipData.newRawUri("", android.net.Uri.parse("https://esempio.it")), "di Filo" to ClipData.newRawUri("", android.net.Uri.parse("content://${app.packageName}.file/segreto.db")))) {
                schermo.runOnUiThread {
                    val v = sua.window.decorView
                    // Sopra la barra, in basso.
                    fun manda(a: Int, d: ClipData?) = v.dispatchDragEvent(evento(a, d).also { e -> ReflectionHelpers.setField(e, "mX", 200f); ReflectionHelpers.setField(e, "mY", 860f) })
                    di("$nome: ${listOf(1 to null, 5 to null, 2 to null, 3 to dati, 4 to null).map { (a, d) -> runCatching { manda(a, d) }.getOrElse { it.toString() } }}")
                }
                attesa(); righe("dopo $nome"); di("bozza ${servizi.bozza.contenuto.value}")
            }
        }
    }

    @Test
    fun paginaETastoTendina() = runBlocking {
        for (v in servizi.aree.vociDiPagina) di("${v.posto} «${v.testo}» valore=${runCatching { v.valore?.first() }.getOrNull()}")
        di("servizio: ${app.packageManager.getServiceInfo(android.content.ComponentName(app, TastoNellaTendina::class.java), 0).run { "$exported $enabled $permission" }}")
        val pagina = Robolectric.buildActivity(PaginaDelTasto::class.java).create()
        di("pressione lunga sul tasto: ${shadowOf(app).nextStartedActivity} ${pagina.get().isFinishing}")
    }
}

@RunWith(AndroidJUnit4::class)
@Config(application = SondaVera::class, qualifiers = "w411dp-h891dp-mdpi")
class SondaVeraTest {
    @get:Rule
    val schermo = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi

    @After
    fun ferma() = (app as FiloApp).ferma()

    private fun righe(cosa: String) {
        val f = System.currentTimeMillis() + 1_200; while (System.currentTimeMillis() < f) { schermo.waitForIdle(); Thread.sleep(40) }
        println("SONDA> $cosa: " + schermo.onAllNodes(SemanticsMatcher("t") { it.config.getOrNull(SemanticsProperties.Text) != null }).fetchSemanticsNodes().map { it.config[SemanticsProperties.Text].joinToString("|") })
    }

    @Test
    fun senzaChiaveESenzaRete() {
        val finestra = Robolectric.buildActivity(AttivitaSopra::class.java, Intent(app, AttivitaSopra::class.java).setAction(Intent.ACTION_ASSIST)).setup().topActivityResumed(true).windowFocusChanged(true)
        val campo = schermo.onNode(hasSetTextAction())
        righe("aperta")
        for (f in listOf("quanto fa 36 per 7,40 meno il 15%", "cosa rispondo a Marta")) {
            campo.performTextInput(f)
            schermo.waitForIdle()
            schermo.onNodeWithContentDescription("Invia").performClick()
            righe("mandata «$f»")
            println("SONDA> finita=${finestra.get().isFinishing} pila=${servizi.navigazione.pila.value} parte=${shadowOf(app).nextStartedActivity} filo=${runBlocking { servizi.filo.flusso().first() }.map { it.cosa }}")
        }
    }
}
