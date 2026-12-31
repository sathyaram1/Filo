package red.filo.app.aree.browserazioni

import android.annotation.SuppressLint
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import red.filo.app.R
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.davanti
import red.filo.app.comune.servizi
import red.filo.app.comune.tornaLaRete
import red.filo.app.comune.versoIlFilo

/** Ciò che sta fuori dall'app, e che nelle prove è finto. */
internal class Attrezzi(
    /** Se Filo è sullo schermo. */
    val davanti: StateFlow<Boolean>,
    val tornaLaRete: Flow<Unit>,
    val avvisi: Avvisi,
    val ora: () -> Long = SystemClock::elapsedRealtime,
    val dove: CoroutineContext = Dispatchers.Main.immediate,
)

/** Le notifiche del telefono di un compito: tutte portano al suo posto nel filo. */
internal interface Avvisi {
    /** Si possono mostrare. Senza, da fuori Filo non si lavora: nessuno saprebbe cosa succede. */
    fun ci(): Boolean

    /** Filo continua mentre l'utente è altrove: lo dice, e chiede ad Android di non chiuderlo. */
    fun lavora(evento: Long, testo: String)
    fun smetti()

    /** Serve l'utente, o è finito. */
    fun serve(evento: Long, testo: String)
    fun togli()
}

internal fun attrezziVeri(servizi: Servizi) = Attrezzi(
    davanti(servizi.contesto.applicationContext as Application), tornaLaRete(servizi.contesto), AvvisiDelTelefono(servizi),
)

private class AvvisiDelTelefono(private val servizi: Servizi) : Avvisi {
    private val contesto = servizi.contesto

    override fun ci() = servizi.permessi.stato(Permesso.AVVISI) == StatoPermesso.DATO

    @SuppressLint("MissingPermission") // Lo guarda [ci].
    private fun mostra(numero: Int, avviso: NotificationCompat.Builder) { if (ci()) NotificationManagerCompat.from(contesto).notify(ETICHETTA, numero, avviso.build()) }
    private fun via(numero: Int) = NotificationManagerCompat.from(contesto).cancel(ETICHETTA, numero)

    override fun lavora(evento: Long, testo: String) {
        mostra(IN_CORSO, inCorso(contesto, evento, testo))
        val lavoro = OneTimeWorkRequestBuilder<ContinuaDaFuori>().setInputData(workDataOf(EVENTO to evento, TESTO to testo))
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build()
        WorkManager.getInstance(contesto).enqueueUniqueWork(LAVORO, ExistingWorkPolicy.REPLACE, lavoro)
    }

    override fun smetti() {
        via(IN_CORSO)
        WorkManager.getInstance(contesto).cancelUniqueWork(LAVORO)
    }

    override fun serve(evento: Long, testo: String) = mostra(SERVE, avviso(contesto, "Filo ha bisogno di te", CANALE_SERVE, NotificationManager.IMPORTANCE_DEFAULT, evento, testo).setAutoCancel(true))
    override fun togli() = via(SERVE)

    companion object {
        const val ETICHETTA = "sito"
        const val IN_CORSO = 21
        const val SERVE = 22
        const val LAVORO = "sito"
        const val EVENTO = "evento"
        const val TESTO = "testo"
        const val CANALE_SERVE = "sito_serve"

        fun inCorso(contesto: Context, evento: Long, testo: String) = avviso(contesto, "Filo lavora su un sito", "sito_in_corso", NotificationManager.IMPORTANCE_LOW, evento, testo).setOngoing(true)

        /** Se suona lo decide il canale, e l'utente lo può cambiare nelle impostazioni del telefono. */
        private fun avviso(contesto: Context, nome: String, canale: String, importanza: Int, evento: Long, testo: String): NotificationCompat.Builder {
            contesto.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(canale, nome, importanza))
            return NotificationCompat.Builder(contesto, canale).setSmallIcon(R.drawable.avviso).setContentTitle("Filo").setContentText(testo)
                .setStyle(NotificationCompat.BigTextStyle().bigText(testo)).setContentIntent(versoIlFilo(contesto, evento))
        }
    }
}

/** Tiene viva l'app mentre il compito va avanti: il lavoro gira altrove, e fermare questo non lo interrompe. */
internal class ContinuaDaFuori(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        BrowserAzioni.di(applicationContext.servizi).daFuori.first { !it }
        return Result.success()
    }

    /** Fino ad Android 11 un lavoro urgente vuole un avviso finché dura. */
    override suspend fun getForegroundInfo() = ForegroundInfo(
        AvvisiDelTelefono.IN_CORSO, AvvisiDelTelefono.inCorso(applicationContext, inputData.getLong(AvvisiDelTelefono.EVENTO, 0), inputData.getString(AvvisiDelTelefono.TESTO).orEmpty()).build(),
    )
}
