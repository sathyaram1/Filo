package red.filo.app.aree.qr

import android.app.Activity
import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.view.HapticFeedbackConstants
import android.view.KeyboardShortcutGroup
import android.view.Menu
import android.view.MotionEvent
import android.view.Window
import androidx.annotation.RequiresApi
import java.lang.ref.WeakReference
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.AttivitaPrincipale

/** Se Filo è davanti e se c'è un dito sullo schermo: chi tocca sta usando il telefono, non sta inquadrando. */
internal class Sguardo : Application.ActivityLifecycleCallbacks {
    val davanti = MutableStateFlow(false)
    val dito = MutableStateFlow(false)
    private var attivita = WeakReference<Activity>(null)

    /** Da una finestra aperta, che è come Android vuole le domande che aspettano un sì. */
    fun apri(intento: Intent): Boolean = attivita.get()?.let {
        try {
            it.startActivityForResult(intento, DOMANDA)
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        }
    } == true

    /** Un colpo solo, e solo se nel telefono la vibrazione al tocco è accesa. */
    fun colpetto() {
        attivita.get()?.window?.decorView?.let { it.post { it.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK) } }
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
        activity.window.callback = Dita(activity.window.callback)
    }

    override fun onActivityResumed(activity: Activity) {
        if (activity !is AttivitaPrincipale) return
        attivita = WeakReference(activity)
        // Chi condivide con Filo sta sopra un'altra app: c'è la barra, ma non è la casa.
        davanti.value = !activity.dentroUnAltraApp
    }

    override fun onActivityPaused(activity: Activity) {
        if (activity !is AttivitaPrincipale) return
        davanti.value = false
        dito.value = false
    }

    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityStopped(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
    override fun onActivityDestroyed(activity: Activity) = Unit

    /** Guarda passare i tocchi e li lascia andare dove andavano. Ciò che sta nel mezzo di Android con un corpo suo va passato a mano. */
    private inner class Dita(private val sotto: Window.Callback) : Window.Callback by sotto {
        override fun dispatchTouchEvent(evento: MotionEvent): Boolean {
            dito.value = evento.actionMasked != MotionEvent.ACTION_UP && evento.actionMasked != MotionEvent.ACTION_CANCEL
            return sotto.dispatchTouchEvent(evento)
        }

        override fun onProvideKeyboardShortcuts(data: List<KeyboardShortcutGroup>?, menu: Menu?, deviceId: Int) = sotto.onProvideKeyboardShortcuts(data, menu, deviceId)

        @RequiresApi(26)
        override fun onPointerCaptureChanged(hasCapture: Boolean) = sotto.onPointerCaptureChanged(hasCapture)
    }

    private companion object {
        const val DOMANDA = 0x5152 // Nessuno ne aspetta la risposta: serve solo che Android sappia chi chiede.
    }
}
