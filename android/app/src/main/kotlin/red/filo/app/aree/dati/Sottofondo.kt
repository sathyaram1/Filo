package red.filo.app.aree.dati

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.CoroutineWorker
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi

/**
 * Non lavora: aspetta chi lavora. Finché c'è, Android non ferma il processo a schermo spento o da un'altra app, e un
 * salvataggio di mezzo minuto arriva in fondo.
 */
internal class TieniVivo(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        applicationContext.servizi.lavoriSuiDati.aspetta()
        return Result.success()
    }

    companion object {
        fun finche(contesto: Context) {
            val richiesta = OneTimeWorkRequestBuilder<TieniVivo>()
            // Prima di Android 12 «subito» vorrebbe una notifica fissa.
            if (Build.VERSION.SDK_INT >= 31) richiesta.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            // Senza, il lavoro si fa lo stesso: regge meno solo se si esce.
            runCatching { WorkManager.getInstance(contesto).enqueue(richiesta.build()) }
        }
    }
}

/** Dice com'è finita a chi nel frattempo è andato altrove. Non chiede il permesso: senza, lo si legge nel filo. */
internal object Avviso {
    private const val CANALE = "dati"
    private const val NUMERO = 3575

    fun seAltrove(servizi: Servizi, frase: String, schermata: String) {
        val stato = ActivityManager.RunningAppProcessInfo().also(ActivityManager::getMyMemoryState)
        // Con Filo che è la casa, «altrove» può essere un'altra sua schermata.
        val davanti = stato.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
        if (davanti && servizi.navigazione.pila.value.last().schermata == schermata) return
        if (servizi.permessi.stato(Permesso.AVVISI) != StatoPermesso.DATO) return
        val contesto = servizi.contesto
        val avvisi = contesto.getSystemService(NotificationManager::class.java) ?: return
        avvisi.createNotificationChannel(NotificationChannel(CANALE, "I tuoi dati", NotificationManager.IMPORTANCE_LOW))
        // Toccata, riporta dov'era: la schermata è ancora in cima alla pila di Filo.
        val apri = PendingIntent.getActivity(contesto, schermata.hashCode(), Intent(contesto, AttivitaPrincipale::class.java), PendingIntent.FLAG_IMMUTABLE)
        avvisi.notify(
            NUMERO,
            Notification.Builder(contesto, CANALE).setSmallIcon(android.R.drawable.stat_sys_download_done).setContentTitle(frase)
                .setContentIntent(apri).setAutoCancel(true).build(),
        )
    }
}
