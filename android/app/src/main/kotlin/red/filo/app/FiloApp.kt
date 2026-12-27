package red.filo.app

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.UserManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flowOf
import red.filo.app.aree.AREE
import red.filo.app.aree.diventarecasa.Riserva
import red.filo.app.comune.AppAndroid
import red.filo.app.comune.Area
import red.filo.app.comune.Aree
import red.filo.app.comune.ComponentiAndroid
import red.filo.app.comune.ConServizi
import red.filo.app.comune.ImpostazioniAndroid
import red.filo.app.comune.Navigazione
import red.filo.app.comune.PermessiAndroid
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.FiloNellArchivio
import red.filo.app.comune.archivio.RicercaNellArchivio
import red.filo.app.comune.bozzaRicordata
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta

open class FiloApp : Application(), ConServizi {
    /** Nelle prove se ne danno altre (`ConAree`), per provare la finestra con schermate che esistono solo lì. */
    protected open val elenco: List<Area> get() = AREE

    override val servizi: ServiziVeri by lazy { ServiziVeri(this, elenco) }

    lateinit var riserva: Riserva
        private set

    /** Prima di `onCreate` e delle librerie che partono da sole: una rottura lì va contata come le altre. */
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        riserva = Riserva(this).apply { ascolta(); allAvvio() }
    }

    private val _aperta = MutableStateFlow(false)

    /** Falso dall'accensione al codice di sblocco: archivio, impostazioni e `servizi` non si possono ancora toccare. */
    val aperta: StateFlow<Boolean> = _aperta

    override fun onCreate() {
        super.onCreate()
        if (!sbloccato()) {
            val alCodice = object : BroadcastReceiver() {
                override fun onReceive(contesto: Context, intent: Intent) {
                    unregisterReceiver(this)
                    apri()
                }
            }
            ContextCompat.registerReceiver(this, alCodice, IntentFilter(Intent.ACTION_USER_UNLOCKED), ContextCompat.RECEIVER_NOT_EXPORTED)
        }
        // Di nuovo: il codice può essere arrivato mentre ci si metteva in ascolto.
        if (sbloccato()) apri()
    }

    private fun sbloccato() = getSystemService(UserManager::class.java).isUserUnlocked

    private fun apri() {
        if (_aperta.value) return
        if (!riserva.accesa) parti()
        _aperta.value = true
    }

    /** Con la casa di riserva accesa non parte niente: ciò che si è rotto è qui dentro. */
    fun parti() = servizi.aree.avvia()
}

/** I servizi dell'app che gira. Nessuno si prepara finché non serve: la casa deve comparire subito. */
class ServiziVeri(override val contesto: Context, elenco: List<Area>) : Servizi {
    override val ambito = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    override val aree = Aree(elenco, this)
    override val archivio by lazy { Archivio.apri(contesto) }
    override val filo by lazy { FiloNellArchivio(archivio.eventi(), { aree.azioni }) }
    override val ricerca by lazy { RicercaNellArchivio(archivio.ricerca()) }
    override val modello by lazy { aree.modello ?: SenzaModello }
    override val componenti = ComponentiAndroid(contesto)
    override val permessi = PermessiAndroid(contesto, componenti)
    override val impostazioni by lazy { ImpostazioniAndroid(contesto) }
    override val navigazione = Navigazione()
    override val bozza by lazy { bozzaRicordata(contesto, ambito) }
    override val app by lazy { AppAndroid(contesto, ambito) }
}

/** Finché nessuna area porta il modello, è come non avere la chiave: tutto il resto funziona. */
private object SenzaModello : Modello {
    override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flowOf(Pezzo.Errore(ErroreModello.CHIAVE))
}
