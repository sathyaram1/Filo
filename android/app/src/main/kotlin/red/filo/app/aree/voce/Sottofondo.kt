package red.filo.app.aree.voce

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import red.filo.app.comune.servizi

/** Trascrive ciò che aspetta la rete anche con Filo chiuso, o dopo un riavvio del telefono. */
internal class LavoroDellaVoce(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result = if (applicationContext.servizi.allaBarra?.ritardi?.lavora() != false) Result.success() else Result.retry()

    companion object {
        const val NOME = "voce"

        fun metti(contesto: Context) {
            val lavoro = OneTimeWorkRequestBuilder<LavoroDellaVoce>()
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(contesto).enqueueUniqueWork(NOME, ExistingWorkPolicy.REPLACE, lavoro)
        }
    }
}
