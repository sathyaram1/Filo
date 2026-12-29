package red.filo.app.aree.file

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import red.filo.app.comune.servizi

/** Legge i documenti vecchi quando non dà fastidio a nessuno. Se si interrompe riprende da dov'era: ogni documento letto è già in archivio. */
class LeggeIDocumenti(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        val indice = File.trovafile(applicationContext.servizi).indice
        // Android può aver appena aperto l'app apposta: senza elenco sembrerebbe tutto letto. Se è spento non arriva mai.
        withTimeoutOrNull(MEZZO_MINUTO) { indice.quanti.filterNotNull().first() } ?: return Result.failure()
        // Android ferma da sé un lavoro dopo dieci minuti: si chiude prima, e si riprende.
        val finito = withTimeoutOrNull(NOVE_MINUTI) { indice.leggi(soloNuovi = false) } ?: return Result.retry()
        return if (finito) Result.success() else Result.failure()
    }

    companion object {
        private const val NOVE_MINUTI = 9 * 60_000L
        private const val MEZZO_MINUTO = 30_000L
        private const val IN_CARICA= "file_in_carica"
        private const val FERMO = "file_fermo"

        /** «In carica o a telefono fermo» per Android sono due lavori: chi arriva secondo trova già fatto. */
        fun accendi(contesto: Context) {
            val lavori = WorkManager.getInstance(contesto)
            fun metti(nome: String, quando: Constraints.Builder) = lavori.enqueueUniqueWork(
                nome, ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<LeggeIDocumenti>().setConstraints(quando.setRequiresStorageNotLow(true).build()).build(),
            )
            metti(IN_CARICA, Constraints.Builder().setRequiresCharging(true))
            metti(FERMO, Constraints.Builder().setRequiresDeviceIdle(true))
        }

        fun spegni(contesto: Context) {
            val lavori = WorkManager.getInstance(contesto)
            listOf(IN_CARICA, FERMO).forEach(lavori::cancelUniqueWork)
        }
    }
}
