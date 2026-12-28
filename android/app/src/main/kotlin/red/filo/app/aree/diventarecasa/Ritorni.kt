package red.filo.app.aree.diventarecasa

import android.app.Activity
import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import red.filo.app.comune.Navigazione

/**
 * Cresce ogni volta che Filo torna davanti. Ruolo, permessi e batteria si cambiano fuori da Filo, e Android non avvisa: si
 * rileggono qui.
 */
object Ritorni {
    private val _conta = MutableStateFlow(0)
    val conta: StateFlow<Int> = _conta.asStateFlow()

    fun segna() = _conta.update { it + 1 }

    /** Lancia [esci], che apre una pagina di Android, e aspetta che l'utente torni. */
    suspend fun dopo(esci: () -> Boolean) {
        val prima = conta.value
        if (esci()) conta.first { it != prima }
    }
}

/** La finestra vista da fuori: quando torna, quando si spegne lo schermo, quando è rimasta in piedi abbastanza. */
internal class Davanti(private val app: Application, private val navigazione: Navigazione, private val riserva: Riserva) : Application.ActivityLifecycleCallbacks {
    private var davanti = false
    private var contato = false

    fun comincia() {
        app.registerActivityLifecycleCallbacks(this)
        val spento = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intento: Intent) { if (davanti) navigazione.allaBase() }
        }
        ContextCompat.registerReceiver(app, spento, IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    override fun onActivityResumed(activity: Activity) {
        davanti = true
        Ritorni.segna()
        if (contato) return
        contato = true
        // Conta il programma, non la finestra: chi passa da qui a WhatsApp in tre secondi ha avuto un avvio buono lo stesso.
        Handler(Looper.getMainLooper()).postDelayed({
            riserva.avvioBuono()
            // Solo se c'è da dirlo: un ritorno inventato farebbe comparire il passo che aspetta dopo un no.
            if (riserva.guarita() != null) Ritorni.segna()
        }, Riserva.UN_MINUTO)
    }

    /** Lo schermo che si spegne ferma la finestra prima di annunciarsi: a quel punto davanti c'era ancora Filo. */
    override fun onActivityPaused(activity: Activity) {
        davanti = false
        if (!app.getSystemService(PowerManager::class.java).isInteractive) navigazione.allaBase()
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityStarted(activity: Activity) {}
    override fun onActivityStopped(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {}
}
