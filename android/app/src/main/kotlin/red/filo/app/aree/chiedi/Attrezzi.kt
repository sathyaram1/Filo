package red.filo.app.aree.chiedi

import android.app.Activity
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Bundle
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext
import red.filo.app.AttivitaPrincipale
import red.filo.app.R
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.senzaSegni
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Ciò che sta fuori dall'app, e che nelle prove è finto. */
internal class Attrezzi(
    val anthropic: Anthropic,
    val cifra: Cifra,
    /** Un segno ogni volta che Internet torna davvero: un Wi-Fi collegato che non porta da nessuna parte non conta. */
    val tornaLaRete: Flow<Unit>,
    /** Chiede ad Android di finire il lavoro anche se Filo viene chiuso. */
    val sveglia: () -> Unit,
    val avvisi: Avvisi,
    /** Se Filo è sullo schermo. */
    val davanti: StateFlow<Boolean>,
    val telefono: Telefono,
    val adesso: () -> Long = System::currentTimeMillis,
    val dormi: suspend (Long) -> Unit = { delay(it) },
)

internal interface Avvisi {
    /** Un avviso per domanda: il nuovo prende il posto di quello di prima. Il tocco apre il filo su [evento]. */
    fun risposta(evento: Long, testo: String)
    fun togliTutti()
}

/** Le tre cose che si chiedono al telefono mentre si usa Filo. */
internal interface Telefono {
    suspend fun copiato(): String?
    fun apriPagina(indirizzo: String)
    suspend fun dici(testo: String)
}

internal fun attrezziVeri(servizi: Servizi): Attrezzi {
    val contesto = servizi.contesto
    return Attrezzi(
        anthropic = Anthropic(),
        cifra = CifraDelTelefono,
        tornaLaRete = reteVera(contesto),
        sveglia = { LavoroInSottofondo.metti(contesto) },
        avvisi = AvvisiDelTelefono(servizi),
        davanti = davanti(contesto.applicationContext as Application),
        telefono = TelefonoVero(contesto),
    )
}

private fun reteVera(contesto: Context): Flow<Unit> = callbackFlow {
    val reti = contesto.getSystemService(ConnectivityManager::class.java)
    val ascolto = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { trySend(Unit) }
    }
    val buone = NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED).build()
    reti.registerNetworkCallback(buone, ascolto)
    awaitClose { reti.unregisterNetworkCallback(ascolto) }
}.conflate()

private fun davanti(app: Application): StateFlow<Boolean> {
    val aperte = MutableStateFlow(0)
    val davanti = MutableStateFlow(false)
    fun conta(quante: Int) {
        aperte.update { it + quante }
        davanti.value = aperte.value > 0
    }
    app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
        override fun onActivityStarted(activity: Activity) = conta(1)
        override fun onActivityStopped(activity: Activity) = conta(-1)
        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
        override fun onActivityResumed(activity: Activity) {}
        override fun onActivityPaused(activity: Activity) {}
        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
        override fun onActivityDestroyed(activity: Activity) {}
    })
    return davanti
}

private class TelefonoVero(private val contesto: Context) : Telefono {
    override suspend fun copiato(): String? = withContext(Dispatchers.Main) {
        contesto.getSystemService(ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(contesto)?.toString()
    }

    override fun apriPagina(indirizzo: String) {
        // Senza un browser Android risponde con un errore: la pagina non si apre, e Filo resta aperto.
        runCatching { contesto.startActivity(Intent(Intent.ACTION_VIEW, indirizzo.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }

    override suspend fun dici(testo: String) = withContext(Dispatchers.Main) { Toast.makeText(contesto, testo, Toast.LENGTH_LONG).show() }
}

internal class AvvisiDelTelefono(private val servizi: Servizi) : Avvisi {
    private val contesto = servizi.contesto

    @android.annotation.SuppressLint("MissingPermission") // Lo guarda la prima riga.
    override fun risposta(evento: Long, testo: String) {
        if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) return
        val apri = AttivitaPrincipale.aperturaDi(contesto, Navigazione.FILO, evento.toString())
        val tocco = PendingIntent.getActivity(contesto, evento.toInt(), apri, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val scritto = senzaSegni(testo).trim()
        val avviso = avviso(contesto).setContentText(scritto).setStyle(NotificationCompat.BigTextStyle().bigText(scritto)).setContentIntent(tocco).setAutoCancel(true)
        NotificationManagerCompat.from(contesto).notify(ETICHETTA, evento.toInt(), avviso.build())
    }

    override fun togliTutti() {
        val avvisi = contesto.getSystemService(NotificationManager::class.java)
        avvisi.activeNotifications.filter { it.tag == ETICHETTA }.forEach { avvisi.cancel(it.tag, it.id) }
    }

    companion object {
        private const val ETICHETTA = "risposta"
        private const val CANALE = "risposte"

        /** Senza suono: lo decide il canale, e l'utente lo può cambiare nelle impostazioni del telefono. */
        fun avviso(contesto: Context): NotificationCompat.Builder {
            contesto.getSystemService(NotificationManager::class.java)
                .createNotificationChannel(NotificationChannel(CANALE, "Risposte di Filo", NotificationManager.IMPORTANCE_LOW))
            return NotificationCompat.Builder(contesto, CANALE).setSmallIcon(R.drawable.avviso).setContentTitle("Filo")
        }
    }
}
