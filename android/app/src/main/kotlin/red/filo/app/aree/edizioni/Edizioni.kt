package red.filo.app.aree.edizioni

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.TelefonoVero
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.contratti.Segnalazioni
import red.filo.app.comune.servizi

/** Ciò che il Play Store vuole dentro l'app: segnalare una risposta e leggere l'informativa. Le due edizioni ce l'hanno uguale. */
object Edizioni : Area {
    override val nome = "edizioni"

    override fun segnalazioni(servizi: Servizi): Segnalazioni {
        val contesto = servizi.contesto
        return Coda(
            File(contesto.filesDir, "segnalazioni"), servizi::mandaSegnalazione, Lucchetto(),
            versione = contesto.packageManager.getPackageInfo(contesto.packageName, 0).versionName.orEmpty(),
            dici = TelefonoVero(contesto)::dici,
        ) { runCatching { LavoroDelleSegnalazioni.metti(contesto) }.onFailure { Log.w("Filo", "La segnalazione non si programma", it) } }
    }

    override fun vociDiPagina(servizi: Servizi) = listOf(
        VoceDiPagina(
            VoceDiPagina.Posto.COSA_VEDE_FILO, "Privacy",
            "Cosa resta su questo telefono, cosa esce, a chi va e come farlo cancellare. Si apre sul sito di Filo.",
        ) { TelefonoVero(servizi.contesto).apriPagina(INFORMATIVA) },
    )

    override fun avvia(servizi: Servizi) {
        servizi.ambito.launch(Dispatchers.IO) {
            val rimaste = servizi.coda?.aspettano().orEmpty()
            if (rimaste.isNotEmpty()) runCatching { LavoroDelleSegnalazioni.metti(servizi.contesto) }
        }
    }
}

/** La stessa che si scrive nel Play Store (android/play/GUIDA.md). */
internal const val INFORMATIVA = "https://filo.red/transparency/privacy-completa.html#filo-sul-telefono"

internal val Servizi.coda get() = aree.segnalazioni as? Coda

/** La stessa porta dei feedback del PC (`src/main/services/feedbackIngresso.js`): il numero lo dà il server. */
internal suspend fun Servizi.mandaSegnalazione(dati: JSONObject): JSONObject? = aree.accesso?.chiedi("feedbackSubmit", dati)

/** Manda ciò che aspetta la rete anche con Filo chiuso, o dopo un riavvio del telefono. */
internal class LavoroDelleSegnalazioni(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result = if (applicationContext.servizi.coda?.lavora() != false) Result.success() else Result.retry()

    companion object {
        fun metti(contesto: Context) {
            val lavoro = OneTimeWorkRequestBuilder<LavoroDelleSegnalazioni>()
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(contesto).enqueueUniqueWork("segnalazioni", ExistingWorkPolicy.REPLACE, lavoro)
        }
    }
}
