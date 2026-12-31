package red.filo.app.comune

import android.content.Intent
import android.os.Bundle
import android.os.PowerManager
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale

/** Una finestra di Filo aperta sopra un'altra app: «Indietro» e l'uscita riportano a quell'app, mai alla casa di Filo. */
abstract class DentroUnAltraApp : AttivitaPrincipale() {
    final override val dentroUnAltraApp get() = true
    private var siChiude: Job? = null

    /** Un permesso, o un'altra finestra aperta da qui: si torna, e chi l'ha chiesta aspetta la risposta. */
    private var aspetta = false

    /** Ciò che deve finire prima che la finestra se ne vada. */
    protected open suspend fun primaDiChiudere() {}

    /** Usciti dal filo o dalla schermata aperta si torna all'altra app: la casa in mezzo sarebbe un «Indietro» in più. */
    protected fun chiudiTornandoAllaBase() = lifecycleScope.launch {
        var dentro = false
        servizi.navigazione.pila.collect { pila ->
            val com = servizi.bozza.contenuto.value
            if (dentro && pila.size == 1 && com.testo.isBlank() && com.allegati.isEmpty()) finish()
            dentro = pila.size > 1
        }
    }

    @Deprecated("Ci passano tutte le strade che aspettano una risposta")
    override fun startActivityForResult(intent: Intent, requestCode: Int, options: Bundle?) {
        aspetta = true
        @Suppress("DEPRECATION")
        super.startActivityForResult(intent, requestCode, options)
    }

    override fun onStart() {
        super.onStart()
        aspetta = false
        siChiude?.cancel()
    }

    /** Chi è andato altrove, tornando all'app di prima deve trovare lei e non Filo. */
    override fun onStop() {
        super.onStop()
        val spento = !getSystemService(PowerManager::class.java).isInteractive
        if (isFinishing || isChangingConfigurations || spento || aspetta) return
        siChiude = lifecycleScope.launch {
            primaDiChiudere()
            finish()
        }
    }
}
