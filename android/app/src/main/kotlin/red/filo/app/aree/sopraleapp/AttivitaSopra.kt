package red.filo.app.aree.sopraleapp

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.comune.Navigazione
import red.filo.app.comune.apriIlFilo
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.DaDire
import red.filo.app.comune.mettiDaParte
import red.filo.app.comune.servizi

/** Ciò che resta quando il telefono gira. Finisce con la finestra: ogni volta che la si chiama la barra ricomincia. */
internal class Sessione : ViewModel() {
    /** Le risposte si mostrano solo se chieste da qui in poi: quelle di prima stanno nel filo. Zero: non è ancora aperta. */
    var apertura by mutableStateOf(0L)
    var daBloccato by mutableStateOf<DaBloccato?>(null)

    /** Una domanda appena mandata, che nel filo non si legge ancora. */
    var mandata by mutableStateOf(false)
    var tolte by mutableStateOf<Tolte?>(null)
}

/** La barra sopra l'app in uso. Si apre col gesto dell'assistente o col tasto nella tendina, anche a telefono bloccato. */
class AttivitaSopra : ComponentActivity() {
    private val sessione by viewModels<Sessione>()
    private val blocco by lazy { getSystemService(KeyguardManager::class.java) }
    private var siChiude: Job? = null

    /** Un permesso chiesto da qui: si torna, e chi l'ha chiesto aspetta la risposta. */
    private var aspetta = false

    /** Il resto lo mostra [FiloSopraLApp]: chiudendosi, questa finestra non deve toccare ciò che c'è di là. */
    private var vaOltre = false

    /** Toccato «Sblocca per continuare»: la frase parte appena il telefono è aperto, da qualunque parte lo si venga a sapere. */
    private var continua = false
    private var ascolta: BroadcastReceiver? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        buttaLoSchermo()
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val app = application as FiloApp
        if (app.riserva.accesa) {
            startActivity(Intent(this, AttivitaPrincipale::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return super.finish()
        }
        app.servizi.permessi.collega(this)
        if (sessione.apertura == 0L) apri()
        if (isFinishing) return
        sopraIlBlocco(sessione.daBloccato != null)
        setContent {
            val chiuso = sessione.daBloccato
            if (chiuso != null) AmbienteFilo(chiuso.bozza, sfondo = null) { BarraDaBloccato(chiuso, ::finish, ::sblocca); DaDire(servizi.permessi) }
            else AmbienteFilo(servizi.bozza, servizi.argomenti, servizi.navigazione::apri, sfondo = null) { BarraSopra(servizi, sessione, ::finish, ::mostraNelFilo); DaDire(servizi.permessi) }
        }
        lifecycleScope.launch { servizi.navigazione.pila.collect(::segui) }
    }

    /** Il gesto con la barra già davanti la chiude. Se intanto non si vedeva più, la si sta chiamando di nuovo. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val davanti = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
        this.intent = intent
        buttaLoSchermo()
        if (davanti) return finish()
        siChiude?.cancel()
        sessione.daBloccato?.lascia()
        apri()
        sopraIlBlocco(sessione.daBloccato != null)
    }

    /** Un telefono può aggiungere all'intento il testo o l'immagine dell'app sotto: qui si tiene solo il gesto, e il resto non si apre. */
    private fun buttaLoSchermo() {
        if (intent?.action == Intent.ACTION_ASSIST) Assistente(this).segnaIlGesto()
        intent = Intent(intent?.action)
    }

    private fun apri() {
        val chiuso = blocco.isKeyguardLocked
        // Sopra la casa di Filo la barra c'è già: una seconda la coprirebbe.
        val sotto = if (chiuso) null else Finestre.sotto(application)
        if (sotto != null) {
            if (!sotto.dentroUnAltraApp && servizi.navigazione.pila.value.size > 1) servizi.navigazione.allaBase()
            servizi.bozza.apriLaTastiera()
            return finish()
        }
        servizi.navigazione.allaBase()
        sessione.apertura = System.currentTimeMillis()
        sessione.mandata = false
        sessione.tolte = null
        sessione.daBloccato = if (chiuso) DaBloccato(servizi).also { it.bozza.apriLaTastiera() } else null
        if (!chiuso) aperto()
    }

    private fun aperto() {
        servizi.bozza.sopraUnApp = true
        servizi.bozza.apriLaTastiera()
    }

    private fun sopraIlBlocco(si: Boolean) {
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(si)
        else @Suppress("DEPRECATION") if (si) window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED) else window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
    }

    private fun sblocca() {
        continua = true
        blocco.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
            override fun onDismissSucceeded() = sbloccato()
            override fun onDismissCancelled() { continua = false }
            override fun onDismissError() { if (blocco.isKeyguardLocked) continua = false else sbloccato() }
        })
    }

    /** La frase passa nella barra di tutti, e parte solo se si era chiesto di continuare. La seconda volta non trova più niente. */
    private fun sbloccato() {
        val chiuso = sessione.daBloccato ?: return
        val manda = continua
        continua = false
        sessione.daBloccato = null
        sopraIlBlocco(false)
        if (!servizi.bozza.contenuto.value.vuoto) servizi.mettiDaParte()
        aperto()
        val frase = chiuso.bozza.prendiTutto()
        if (frase.vuoto) return
        servizi.bozza.scrivi(frase.testo)
        if (manda) servizi.manda()
    }

    private fun guardaIlBlocco() {
        if (sessione.daBloccato != null && !blocco.isKeyguardLocked) sbloccato()
    }

    override fun onResume() {
        super.onResume()
        guardaIlBlocco()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) guardaIlBlocco()
    }

    /** Una domanda mandata resta qui, dove arriva la risposta. Il resto vuole tutta la pagina. */
    private fun segui(pila: List<Navigazione.Posto>) {
        // Se la pagina l'ha aperta un avviso toccato, davanti c'è già la finestra di Filo.
        if (pila.size == 1 || sessione.daBloccato != null || isFinishing || !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return
        if (pila.last() == Navigazione.Posto(Navigazione.FILO)) {
            sessione.mandata = true
            sessione.tolte = null
            servizi.navigazione.indietro()
        } else {
            vaOltre = true
            startActivity(Intent(this, FiloSopraLApp::class.java))
            finish()
        }
    }

    private fun mostraNelFilo(evento: Long) = servizi.apriIlFilo(evento)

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
        val chiuso = sessione.daBloccato ?: return
        chiuso.riprendi()
        ascolta = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intento: Intent) = sbloccato()
        }.also { ContextCompat.registerReceiver(this, it, IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_NOT_EXPORTED) }
    }

    /** Chi è andato altrove, tornando deve trovare la sua app. La frase a metà non si perde. */
    override fun onStop() {
        super.onStop()
        ascolta?.let(::unregisterReceiver)
        ascolta = null
        if (isChangingConfigurations || aspetta || vaOltre) return
        val chiuso = sessione.daBloccato
        if (chiuso == null) {
            if (sessione.apertura != 0L) servizi.mettiDaParte()
            return finish()
        }
        chiuso.lascia()
        if (isFinishing || !getSystemService(PowerManager::class.java).isInteractive) return finish()
        // L'orologio che prende il timer può passare davanti un istante: chiusa subito, non si vedrebbe che è partito.
        siChiude = lifecycleScope.launch { delay(3_000); finish() }
    }

    override fun finish() {
        if (!isFinishing) {
            servizi.bozza.sopraUnApp = false
            // Il prossimo che apre Filo trova la casa, e non le lettere con cui da qui si è aperta un'app.
            if (sessione.apertura != 0L && !vaOltre) servizi.navigazione.allaBase()
        }
        super.finish()
    }
}
