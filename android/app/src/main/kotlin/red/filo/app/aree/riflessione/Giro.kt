package red.filo.app.aree.riflessione

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.PowerManager
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.time.LocalTime
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.servizi

/** Bussa ogni mezz'ora: se è notte e il telefono è in carica e fermo si lavora, finché lo resta. Interrotto, riprende alla prossima. */
class Giro(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        bussa(applicationContext.servizi, LocalTime.now())
        return Result.success()
    }

    companion object {
        private const val NOME = "riflessione_giro"
        private val NOTTE_FONDA = 0..6

        internal suspend fun bussa(servizi: Servizi, ora: LocalTime) {
            if (servizi.impostazioni.leggi(ACCESA) && ora.hour in NOTTE_FONDA) finchéFermo(servizi.contesto) { Notte(servizi).lavora() }
        }

        fun accendi(contesto: Context) {
            val quando = Constraints.Builder().setRequiresCharging(true).setRequiresDeviceIdle(true).setRequiredNetworkType(NetworkType.CONNECTED).build()
            WorkManager.getInstance(contesto).enqueueUniquePeriodicWork(
                NOME, ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<Giro>(30, TimeUnit.MINUTES).setConstraints(quando).build(),
            )
        }

        /** Anche a metà di una notte: il lavoro in corso si ferma. */
        fun spegni(contesto: Context) {
            WorkManager.getInstance(contesto).cancelUniqueWork(NOME)
        }
    }
}

/** Le condizioni del lavoro dicono quando partire; per fermarsi subito, a schermo acceso o a cavo staccato, si ascolta il telefono. */
internal suspend fun finchéFermo(contesto: Context, fai: suspend () -> Unit) = coroutineScope {
    val lavoro = launch(start = CoroutineStart.LAZY) { fai() }
    val sveglia = object : BroadcastReceiver() {
        override fun onReceive(contesto: Context, cosa: Intent) = lavoro.cancel()
    }
    val cosa = IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_POWER_DISCONNECTED) }
    ContextCompat.registerReceiver(contesto, sveglia, cosa, ContextCompat.RECEIVER_NOT_EXPORTED)
    try {
        // Si guarda dopo aver cominciato ad ascoltare: fra le due cose non deve sfuggire niente.
        if (fermo(contesto)) lavoro.join() else lavoro.cancel()
    } finally {
        contesto.unregisterReceiver(sveglia)
    }
}

/** In carica vuol dire col cavo: a batteria piena il telefono non dice più che sta caricando. */
private fun fermo(contesto: Context): Boolean {
    val batteria = ContextCompat.registerReceiver(contesto, null, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
    return (batteria?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0 && !contesto.getSystemService(PowerManager::class.java).isInteractive
}
