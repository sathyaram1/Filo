package red.filo.app.aree.mani

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import red.filo.app.FiloApp
import red.filo.app.comune.servizi

/** Android lo tiene acceso finché l'utente lascia il permesso. Da solo non fa niente: dà al [Motore] gli occhi e le mani. */
class ServizioMani : AccessibilityService() {
    private var ambito: CoroutineScope? = null
    private var telefono: TelefonoVero? = null
    private var striscia: StrisciaSopra? = null

    override fun onServiceConnected() {
        // Con la casa di riserva accesa i servizi sono la parte che si è rotta.
        if ((application as? FiloApp)?.riserva?.accesa == true) return
        // Riacceso dalla pagina di Android senza aver letto cosa vedrà, o dopo «Cancella tutto».
        if (Build.VERSION.SDK_INT < Accesso.DA || !Accesso.consentito(servizi)) return disableSelf()
        smonta()
        val qui = CoroutineScope(SupervisorJob() + Dispatchers.Default).also { ambito = it }
        val occhi = TelefonoVero(this, Mani.portineria(servizi)::apri).also { telefono = it }
        val sopra = StrisciaSopra(this, occhi::suo).also { striscia = it }
        val motore = Mani.motore(servizi, occhi, sopra, qui)
        sopra.motore = motore
        Mani.collegato.value = motore
        Accesso.guarda(servizi)
    }

    /** Senza testo e solo durante un compito: vedi [TelefonoVero.collega]. */
    override fun onAccessibilityEvent(evento: AccessibilityEvent) {
        if (evento.eventType != AccessibilityEvent.TYPE_TOUCH_INTERACTION_START || telefono?.collegato != true) return
        ambito?.launch {
            // Esplorare la striscia col dito non è toccare lo schermo: lo si sa un attimo dopo.
            delay(ESPLORA)
            val suFilo = striscia?.appenaEsplorata == true || runCatching { findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY)?.packageName == packageName }.getOrDefault(false)
            if (!suFilo) Mani.collegato.value?.succede(Interruzione.TOCCO)
        }
    }

    override fun onInterrupt() {}

    override fun onUnbind(intent: Intent?): Boolean {
        Mani.collegato.value?.ferma("Android ha tolto il permesso")
        smonta()
        if ((application as? FiloApp)?.riserva?.accesa != true) Accesso.guarda(servizi)
        return super.onUnbind(intent)
    }

    private fun smonta() {
        Mani.collegato.value = null
        telefono?.scollega()
        striscia?.togli()
        ambito?.cancel()
        ambito = null
        telefono = null
        striscia = null
    }

    override fun onDestroy() {
        smonta()
        super.onDestroy()
    }

    private companion object {
        const val ESPLORA = 300L
    }
}
