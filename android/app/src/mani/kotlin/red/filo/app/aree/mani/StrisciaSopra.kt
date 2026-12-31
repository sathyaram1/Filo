package red.filo.app.aree.mani

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.widget.FrameLayout
import androidx.annotation.RequiresApi
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ComposeView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.contratti.Icona

/** La [Striscia] sopra le altre app. Vede anche quando il dito tocca altrove, e lì Filo lascia il posto. [suo]: il tocco è di Filo. */
@RequiresApi(34)
internal class StrisciaSopra(private val servizio: AccessibilityService, private val suo: (MotionEvent) -> Boolean) : Insegna, Comandi {
    var motore: Motore? = null
    private val finestre = servizio.getSystemService(WindowManager::class.java)
    private val principale = Handler(Looper.getMainLooper())
    private var vista: Radice? = null
    private var coperta by mutableStateOf(false)
    @Volatile private var toccata = 0L

    /** Il dito è sulla striscia, non sull'app: con la lettura dello schermo ci passa sopra prima di premere. */
    val appenaEsplorata get() = SystemClock.uptimeMillis() - toccata < 800

    private val misure = WindowManager.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH, PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.TOP
        title = "Filo"
    }

    /** Si torna solo quando si vede davvero: è la promessa che nessun gesto parte prima. */
    override suspend fun mostra(): Boolean = withContext(Dispatchers.Main) {
        if (vista?.isAttachedToWindow == true) return@withContext true
        val disegnata = CompletableDeferred<Unit>()
        coperta = false
        val nuova = Radice()
        val messa = runCatching {
            nuova.viewTreeObserver.registerFrameCommitCallback { disegnata.complete(Unit) }
            finestre.addView(nuova, misure.apply { gravity = Gravity.TOP })
        }.isSuccess
        if (!messa) return@withContext false
        vista = nuova
        (withTimeoutOrNull(COMPARE) { disegnata.await() } != null).also { if (!it) via() }
    }

    override fun togli() { principale.post(::via) }

    private fun via() {
        val era = vista ?: return
        vista = null
        runCatching { finestre.removeView(era) }
    }

    override fun alt() { motore?.alt() }
    override fun ferma() { motore?.ferma() }
    override fun riprendi() { motore?.riprendi() }
    override fun mandaVia() { motore?.mandaVia() }
    override fun maiPiu() { motore?.maiPiu() }
    override fun rispondi(domanda: Stato, risposta: Any) { motore?.rispondi(domanda, risposta) }

    /** L'elenco dei passi copre l'app: Filo si ferma, e riprende solo con un tocco. */
    override fun passi() {
        if (motore?.toccata() == true) return
        motore?.pausa("Fermo mentre guardi i passi")
        apri(SCHERMATA_PASSI)
    }

    override fun cambia(pacchetto: String) {
        Mani.daCambiare.value = pacchetto
        apri(SCHERMATA_MANI)
    }

    private fun apri(schermata: String) = servizio.startActivity(AttivitaPrincipale.su(servizio, schermata).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

    /** La lettura dello schermo, i comandi a voce, gli interruttori per chi non usa le mani: strumenti veri, dichiarati tali. */
    private fun conVoce() = servizio.getSystemService(AccessibilityManager::class.java)
        .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
        .any { it.isAccessibilityTool && it.resolveInfo?.serviceInfo?.packageName != servizio.packageName }

    private inner class Radice : FrameLayout(servizio), SavedStateRegistryOwner {
        private val vita = LifecycleRegistry(this)
        private val ricordi = SavedStateRegistryController.create(this)
        override val lifecycle: Lifecycle get() = vita
        override val savedStateRegistry get() = ricordi.savedStateRegistry

        init {
            ricordi.performRestore(null)
            setViewTreeLifecycleOwner(this)
            setViewTreeSavedStateRegistryOwner(this)
            addView(ComposeView(servizio).apply {
                setContent {
                    val m = motore ?: return@setContent
                    val stato by m.stato.collectAsState()
                    val inBasso by m.inBasso.collectAsState()
                    // Uno schermo che si spegne ferma il compito.
                    LaunchedEffect(stato) { this@Radice.keepScreenOn = stato is Stato.Lavora }
                    LaunchedEffect(inBasso) { sposta(if (inBasso) Gravity.BOTTOM else Gravity.TOP) }
                    val voce = remember(stato) { conVoce() }
                    val icona = (stato as? Stato.AppNuova)?.let { Icone.immagine(Icona.App(it.pacchetto)) }
                    Striscia(stato, this@StrisciaSopra, voce, coperta, icona)
                }
            })
        }

        override fun onAttachedToWindow() {
            super.onAttachedToWindow()
            vita.currentState = Lifecycle.State.RESUMED
        }

        override fun onDetachedFromWindow() {
            super.onDetachedFromWindow()
            vita.currentState = Lifecycle.State.DESTROYED
            if (vista === this) {
                vista = null
                motore?.ferma("La striscia è sparita")
            }
        }

        override fun onFilterTouchEventForSecurity(evento: MotionEvent): Boolean {
            val sotto = evento.flags and (MotionEvent.FLAG_WINDOW_IS_OBSCURED or MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED) != 0
            if (evento.actionMasked == MotionEvent.ACTION_DOWN) coperta = sotto
            // «Ferma» deve funzionare anche da coperta: a chiudersi sono solo le risposte.
            return !sotto || motore?.stato?.value.let { it is Stato.Lavora || it is Stato.Pausa || it is Stato.Finito }
        }

        override fun dispatchTouchEvent(evento: MotionEvent): Boolean {
            if (evento.actionMasked == MotionEvent.ACTION_OUTSIDE) {
                if (!suo(evento)) motore?.succede(Interruzione.TOCCO)
                return true
            }
            toccata = SystemClock.uptimeMillis()
            return super.dispatchTouchEvent(evento)
        }

        override fun dispatchHoverEvent(evento: MotionEvent): Boolean {
            toccata = SystemClock.uptimeMillis()
            return super.dispatchHoverEvent(evento)
        }
    }

    private fun sposta(dove: Int) {
        val v = vista ?: return
        if (misure.gravity == dove) return
        misure.gravity = dove
        runCatching { finestre.updateViewLayout(v, misure) }
    }

    private companion object {
        const val COMPARE = 2_000L
    }
}
