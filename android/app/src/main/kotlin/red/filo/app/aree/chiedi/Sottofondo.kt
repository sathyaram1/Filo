package red.filo.app.aree.chiedi

import android.app.Notification
import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import red.filo.app.comune.servizi

/**
 * Tiene viva l'app finché c'è una domanda da finire, e la riaccende quando torna la rete, anche dopo un riavvio. Le domande
 * girano altrove ([Motore]): fermare questo lavoro non ne interrompe nessuna.
 */
internal class LavoroInSottofondo(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result = if (applicationContext.servizi.domandeAFilo.motore.lavora()) Result.success() else Result.retry()

    /** Fino ad Android 11 un lavoro urgente vuole un avviso finché dura. */
    override suspend fun getForegroundInfo(): ForegroundInfo {
        val avviso: Notification = AvvisiDelTelefono.avviso(applicationContext).setContentText("Filo sta rispondendo").setOngoing(true).build()
        return ForegroundInfo(AVVISO, avviso)
    }

    companion object {
        private const val AVVISO = 1
        const val NOME = "chiedi"

        fun metti(contesto: Context) {
            val lavoro = OneTimeWorkRequestBuilder<LavoroInSottofondo>()
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
                .build()
            // Quello di prima può star aspettando da un'ora un altro tentativo: la domanda nuova parte adesso.
            WorkManager.getInstance(contesto).enqueueUniqueWork(NOME, ExistingWorkPolicy.REPLACE, lavoro)
        }
    }
}
