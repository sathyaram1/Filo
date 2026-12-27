package red.filo.app.aree.ascolto

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.service.notification.NotificationListenerService
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.servizi

/** L'unico lavoro periodico dell'ascolto: dice «ci sono ancora», e se Android si è staccato chiede di riagganciarsi. */
class SegnoDiVita(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        if (Ascolto.registro(applicationContext.servizi).segno()) riaggancia(applicationContext)
        return Result.success()
    }

    companion object {
        private const val NOME = "ascolto_segno_di_vita"

        /** Mezz'ora: da Android 11 l'ora in cui Filo è stato chiuso la dice il telefono, e questo serve solo a ripartire. */
        fun accendi(contesto: Context) {
            WorkManager.getInstance(contesto).enqueueUniquePeriodicWork(NOME, ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<SegnoDiVita>(30, TimeUnit.MINUTES).build())
        }

        fun spegni(contesto: Context) {
            WorkManager.getInstance(contesto).cancelUniqueWork(NOME)
        }
    }
}

fun riaggancia(contesto: Context) = NotificationListenerService.requestRebind(ComponentName(contesto, ServizioAscolto::class.java))

class Fermata(val quando: Long, val causa: Causa)

fun fermataDiAndroid(contesto: Context): Fermata? {
    if (Build.VERSION.SDK_INT < 30) return null
    val ultima = contesto.getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(null, 0, 5)
        .firstOrNull { it.processName == contesto.packageName } ?: return null
    val causa = when (ultima.reason) {
        ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE, ApplicationExitInfo.REASON_ANR,
        ApplicationExitInfo.REASON_INITIALIZATION_FAILURE, ApplicationExitInfo.REASON_EXIT_SELF -> Causa.NON_SI_SA
        else -> Causa.CHIUSO
    }
    return Fermata(ultima.timestamp, causa)
}
