package red.filo.app.aree.chiedi

import android.app.Activity
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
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
import red.filo.app.R
import red.filo.app.comune.Cifra
import red.filo.app.comune.CifraDelTelefono
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.senzaSegni
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.versoIlFilo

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

internal class AvvisiDelTelefono(private val servizi: Servizi) : Avvisi {
    private val contesto = servizi.contesto

    @android.annotation.SuppressLint("MissingPermission") // Lo guarda la prima riga.
    override fun risposta(evento: Long, testo: String) {
        if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) return
        val scritto = senzaSegni(testo).trim()
        val avviso = avviso(contesto).setContentText(scritto).setStyle(NotificationCompat.BigTextStyle().bigText(scritto))
            .setContentIntent(versoIlFilo(contesto, evento)).setAutoCancel(true)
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
