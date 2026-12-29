package red.filo.app.comune

import android.app.Activity
import android.app.Application
import android.app.SearchManager
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Bundle
import android.widget.Toast
import androidx.core.net.toUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext

// Ciò che sta attorno a Filo e che più aree guardano: la rete, se Filo è sullo schermo, le cose copiate. Nelle prove è finto.

/** Un segno ogni volta che Internet torna davvero: un Wi-Fi collegato che non porta da nessuna parte non conta. */
internal fun reteVera(contesto: Context): Flow<Unit> = callbackFlow {
    val reti = contesto.getSystemService(ConnectivityManager::class.java)
    val ascolto = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { trySend(Unit) }
    }
    val buone = NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED).build()
    reti.registerNetworkCallback(buone, ascolto)
    awaitClose { reti.unregisterNetworkCallback(ascolto) }
}.conflate()

/** Se Filo è sullo schermo. */
internal fun davanti(app: Application): StateFlow<Boolean> {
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

/** Le cose che si chiedono al telefono mentre si usa Filo. */
internal interface Telefono {
    suspend fun copiato(): String?
    fun apriPagina(indirizzo: String)

    /** Nel browser, o nell'app che l'utente usa per cercare. */
    fun cercaSulWeb(parole: String)
    suspend fun dici(testo: String)
}

internal class TelefonoVero(private val contesto: Context) : Telefono {
    override suspend fun copiato(): String? = withContext(Dispatchers.Main) {
        contesto.getSystemService(ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(contesto)?.toString()
    }

    override fun apriPagina(indirizzo: String) {
        // Senza un browser Android risponde con un errore: la pagina non si apre, e Filo resta aperto.
        apri(Intent(Intent.ACTION_VIEW, indirizzo.toUri()))
    }

    override fun cercaSulWeb(parole: String) {
        if (apri(Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, parole))) return
        apriPagina("https://www.google.it/search".toUri().buildUpon().appendQueryParameter("q", parole).build().toString())
    }

    private fun apri(intento: Intent) = runCatching { contesto.startActivity(intento.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess

    override suspend fun dici(testo: String) = withContext(Dispatchers.Main) { Toast.makeText(contesto, testo, Toast.LENGTH_LONG).show() }
}
