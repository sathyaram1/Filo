package red.filo.app.aree.ingresso

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import okhttp3.OkHttpClient
import red.filo.app.AttivitaPrincipale
import red.filo.app.R
import red.filo.app.comune.Cifra
import red.filo.app.comune.CifraDelTelefono
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.TelefonoVero
import red.filo.app.comune.contratti.ADESSO_POSSO
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.davanti
import red.filo.app.comune.servizi
import red.filo.app.comune.tornaLaRete
import red.filo.app.comune.versoIlFilo

/** Ciò che sta fuori dall'app, e che nelle prove è finto. */
internal class Attrezzi(
    val indirizzi: Indirizzi,
    val http: OkHttpClient,
    val versione: String,
    val cifra: Cifra,
    val tornaLaRete: Flow<Unit>,
    /** Se Filo è sullo schermo. */
    val davanti: StateFlow<Boolean>,
    val telefono: Telefono,
    /** Il posto è arrivato a Filo chiuso. Il tocco porta alla prima domanda rimasta, se ce n'è una. */
    val avvisa: (evento: Long?) -> Unit,
    /** Se ricontrollare anche a Filo chiuso. */
    val sottofondo: (Boolean) -> Unit,
    val adesso: () -> Long = System::currentTimeMillis,
    /** Quanto aspetta, in millisecondi, una domanda o un invito prima di dire che non ci si collega. */
    val pazienza: Long = 20_000,
)

internal fun attrezziVeri(servizi: Servizi): Attrezzi {
    val contesto = servizi.contesto
    return Attrezzi(
        indirizzi = Indirizzi(),
        http = OkHttpClient(),
        versione = contesto.packageManager.getPackageInfo(contesto.packageName, 0).versionName.orEmpty(),
        cifra = CifraDelTelefono,
        tornaLaRete = tornaLaRete(contesto),
        davanti = davanti(contesto.applicationContext as Application),
        telefono = TelefonoVero(contesto),
        avvisa = { avvisa(servizi, it) },
        sottofondo = { acceso ->
            runCatching { if (acceso) RicontrolloDelPosto.accendi(contesto) else RicontrolloDelPosto.spegni(contesto) }.onFailure { Log.w("Filo", "Il ricontrollo del posto non si programma", it) }
        },
    )
}

@android.annotation.SuppressLint("MissingPermission") // Lo guarda la prima riga.
private fun avvisa(servizi: Servizi, evento: Long?) {
    if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) return
    val contesto = servizi.contesto
    // Senza suono, come le risposte: lo decide il canale.
    contesto.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CANALE, "Quando Filo può risponderti", NotificationManager.IMPORTANCE_LOW))
    val dove = evento?.let { versoIlFilo(contesto, it) } ?: PendingIntent.getActivity(contesto, 0, Intent(contesto, AttivitaPrincipale::class.java), PendingIntent.FLAG_IMMUTABLE)
    val avviso = NotificationCompat.Builder(contesto, CANALE).setSmallIcon(R.drawable.avviso).setContentTitle("Filo").setContentText(ADESSO_POSSO).setContentIntent(dove).setAutoCancel(true)
    NotificationManagerCompat.from(contesto).notify(CANALE, 0, avviso.build())
}

private const val CANALE = "posto"

/** Finché si aspetta un posto. Un quarto d'ora, come sul PC, è il minimo che Android concede; col telefono fermo aspetta di più. */
class RicontrolloDelPosto(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        (applicationContext.servizi.aree.accesso as? Posto)?.ricontrolla()
        return Result.success()
    }

    companion object {
        private const val NOME = "ingresso_posto"

        fun accendi(contesto: Context) {
            WorkManager.getInstance(contesto).enqueueUniquePeriodicWork(
                NOME, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<RicontrolloDelPosto>(15, TimeUnit.MINUTES).setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED)).build(),
            )
        }

        fun spegni(contesto: Context) {
            WorkManager.getInstance(contesto).cancelUniqueWork(NOME)
        }
    }
}
