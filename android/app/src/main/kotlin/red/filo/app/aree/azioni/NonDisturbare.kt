package red.filo.app.aree.azioni

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.NotificationManager.INTERRUPTION_FILTER_ALL
import android.app.NotificationManager.INTERRUPTION_FILTER_PRIORITY
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.core.content.edit
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.alle
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Parametro.Tipo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi

/**
 * La modalità che lascia passare le sveglie, mai il silenzio totale. Ciò che ha acceso Filo, e fino a quando, sta scritto:
 * lo spegnimento regge Filo chiuso e il telefono riavviato.
 */
internal class NonDisturbare(telefono: Telefono) : AzioneDelTelefono(telefono), Interruttore {
    override val nome = "non_disturbare"
    override val descrizione = "Accende o spegne «Non disturbare», anche fino a un'ora o per un po'. Le sveglie suonano lo stesso. Chi altro può passare lo decide l'utente nel telefono: non prometterlo."
    override val parametri = listOf(
        Parametro("acceso", "Vero per accenderlo", Tipo.SI_NO),
        Parametro("fino_alle", "HH:MM a cui spegnerlo da sé", obbligatorio = false),
        Parametro("minuti", "O dopo quanti minuti spegnerlo", Tipo.INTERO, obbligatorio = false),
        Parametro("tranne", "Chi deve poter passare, se l'utente lo dice", obbligatorio = false),
    )
    override val costo = Costo.SI_DISFA

    /** [fino] è zero se non finisce da sé. [nostro]: l'ha acceso Filo. */
    private data class Stato(val filtro: Int, val nostro: Boolean, val fino: Long)

    private val android get() = contesto.getSystemService(NotificationManager::class.java)
    private val scritto by lazy { contesto.getSharedPreferences("non_disturbare", Context.MODE_PRIVATE) }
    private fun stato() = android.currentInterruptionFilter.let { filtro ->
        val nostro = filtro != INTERRUPTION_FILTER_ALL && scritto.getBoolean("nostro", false)
        Stato(filtro, nostro, if (nostro) scritto.getLong("fino", 0) else 0)
    }

    override val cambiamenti: Flow<Unit>
        get() = contesto.ascolta(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED)
            // Spento a mano: se poi lo riaccende l'utente, quello non è più di Filo e non finisce alla nostra ora.
            .onEach { if (android.currentInterruptionFilter == INTERRUPTION_FILTER_ALL) dimentica() }

    /** Nullo se dura finché non lo spegni; fallito se l'ora non si capisce. */
    private fun fine(a: JSONObject): Result<Long>? {
        val detta = a.testo("fino_alle")
        val minuti = a.numero("minuti")
        return when {
            detta != null -> runCatching { (quando(leggiOra(detta)!!, null, a.scritta(telefono).ora()) as Quando.Alle).momento.millis }
            minuti != null -> runCatching { a.scritta(telefono) + (minuti * 60_000).toLong().also { require(it > 0) } }
            else -> null
        }
    }

    private fun detto(fino: Long): String {
        val ora = fino.ora()
        val giorno = ora.toLocalDate()
        val oggi = telefono.adesso().ora().toLocalDate()
        return "«Non disturbare» fino " + (if (giorno > oggi.plusDays(1)) "a ${giorno.detto(oggi)}, " else "") + alle(ora.toLocalTime())
    }

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        if (!(argomenti.siNo("acceso") ?: return null)) return Anteprima("Spegnere «Non disturbare»", "Spegni", argomenti)
        val fine = fine(argomenti)
        val frase = if (fine == null) "Accendere «Non disturbare»" else detto(fine.getOrNull() ?: return null)
        return Anteprima(frase + argomenti.testo("tranne")?.let { ", tranne $it: lo scegli nella pagina del telefono" }.orEmpty(), "Accendi", argomenti)
    }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val acceso = argomenti.siNo("acceso") ?: return EsitoAzione.NonRiuscita("«Non disturbare» va acceso o spento?")
        val fino = fine(argomenti)?.let { it.getOrNull() ?: return EsitoAzione.NonRiuscita("Fino a quando? Scrivi per esempio «non disturbare fino alle 7»") } ?: 0
        if (acceso && fino != 0L && fino <= telefono.adesso()) return EsitoAzione.NonRiuscita("Il momento è passato: doveva finire ${alle(fino.ora().toLocalTime())}")
        if (servizi.permessi.stato(Permesso.NON_DISTURBARE) != StatoPermesso.DATO) {
            if (argomenti.siNo(CHIEDI) != true) {
                val si = argomenti.seguito(Permesso.NON_DISTURBARE.motivo, CHIEDI to true)
                return EsitoAzione.NonRiuscita("Per «Non disturbare» il telefono vuole un permesso", listOf(si), daScegliere = true)
            }
            if (servizi.permessi.chiedi(Permesso.NON_DISTURBARE) != StatoPermesso.DATO) {
                return EsitoAzione.NonRiuscita("Senza quel permesso non posso: «Non disturbare» si accende dalla tendina del telefono")
            }
        }
        val prima = stato()
        return if (acceso) accendi(argomenti, prima, fino) else spegni(prima)
    }

    private suspend fun accendi(argomenti: JSONObject, prima: Stato, fino: Long): EsitoAzione {
        if (prima.filtro != INTERRUPTION_FILTER_ALL && !prima.nostro) {
            return EsitoAzione.Fatta("«Non disturbare» era già acceso dal telefono" + if (fino == 0L) "" else ": finisce quando dice lui, non all'ora che hai scritto")
        }
        if (!metti(INTERRUPTION_FILTER_PRIORITY)) return EsitoAzione.NonRiuscita("Il telefono non ha acceso «Non disturbare»: prova dalla tendina", listOf(argomenti.seguito("Riprova")))
        ricorda(fino)
        val sveglieFerme = Build.VERSION.SDK_INT >= 28 && android.notificationPolicy.priorityCategories and NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS == 0
        val tranne = argomenti.testo("tranne")
        if (tranne != null) {
            try {
                telefono.apri(Intent(Settings.ACTION_ZEN_MODE_PRIORITY_SETTINGS))
            } catch (_: NonDavanti) { // Resta la voce «Scegli chi passa».
            }
        }
        val frase = (if (fino == 0L) "«Non disturbare» acceso" else detto(fino)) +
            (if (sveglieFerme) ". Nel telefono hai scelto di non far passare nemmeno le sveglie" else "") +
            (if (tranne != null) ". Per far passare $tranne, sceglilo nella pagina del telefono" else "")
        val chiPassa = Seguito("Scegli chi passa", "apri_impostazioni", JSONObject().put("pagina", "eccezioni_non_disturbare").toString(), resta = true)
        return EsitoAzione.Fatta(frase, ricevuta = ricevuta(prima, INTERRUPTION_FILTER_PRIORITY, fino), seguiti = listOf(chiPassa))
    }

    private suspend fun spegni(prima: Stato): EsitoAzione {
        if (prima.filtro == INTERRUPTION_FILTER_ALL) return EsitoAzione.Fatta("«Non disturbare» era già spento")
        // Dalle versioni recenti di Android un'app spegne solo ciò che ha acceso lei.
        if (!metti(INTERRUPTION_FILTER_ALL)) return EsitoAzione.NonRiuscita("«Non disturbare» l'ha acceso il telefono: si spegne dalla tendina")
        dimentica()
        return EsitoAzione.Fatta("«Non disturbare» spento", ricevuta = ricevuta(prima, INTERRUPTION_FILTER_ALL, 0))
    }

    /** Android cambia un attimo dopo averglielo chiesto. */
    private suspend fun metti(filtro: Int): Boolean {
        android.setInterruptionFilter(filtro)
        repeat(10) { if (android.currentInterruptionFilter == filtro) return true else delay(50) }
        return false
    }

    private fun ricevuta(prima: Stato, dopo: Int, finoDopo: Long) =
        JSONObject().put("filtro", prima.filtro).put("nostro", prima.nostro).put("fino", prima.fino).put("dopo", dopo).put("fino_dopo", finoDopo).toString()

    override suspend fun siDisfaAncora(ricevuta: String): Boolean {
        val r = JSONObject(ricevuta)
        val adesso = stato()
        return adesso.filtro == r.getInt("dopo") && adesso.fino == r.getLong("fino_dopo") && servizi.permessi.stato(Permesso.NON_DISTURBARE) == StatoPermesso.DATO
    }

    override suspend fun annulla(ricevuta: String): Boolean {
        if (!siDisfaAncora(ricevuta)) return false
        val r = JSONObject(ricevuta)
        val fino = r.getLong("fino")
        // Era acceso fino a un'ora che intanto è passata: rimetterlo lo lascerebbe acceso per sempre.
        val filtro = if (fino != 0L && fino <= telefono.adesso()) INTERRUPTION_FILTER_ALL else r.getInt("filtro")
        if (!metti(filtro)) return false
        if (filtro != INTERRUPTION_FILTER_ALL && r.getBoolean("nostro")) ricorda(fino) else dimentica()
        return true
    }

    private fun ricorda(fino: Long) {
        scritto.edit(commit = true) { putBoolean("nostro", true).putLong("fino", fino) }
        val sveglie = contesto.getSystemService(AlarmManager::class.java)
        val lavori = WorkManager.getInstance(contesto)
        if (fino == 0L) {
            sveglie.cancel(chiama())
            lavori.cancelUniqueWork(FINE)
            return
        }
        // La sveglia arriva anche col telefono che dorme ma non regge un riavvio; il lavoro sì.
        sveglie.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fino, chiama())
        val traQuanto = (fino - telefono.adesso()).coerceAtLeast(0)
        lavori.enqueueUniqueWork(FINE, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<LavoroFineNonDisturbare>().setInitialDelay(traQuanto, TimeUnit.MILLISECONDS).build())
    }

    private fun dimentica() {
        if (!scritto.contains("nostro")) return
        scritto.edit(commit = true) { clear() }
        contesto.getSystemService(AlarmManager::class.java).cancel(chiama())
        WorkManager.getInstance(contesto).cancelUniqueWork(FINE)
    }

    private fun chiama() = PendingIntent.getBroadcast(contesto, 0, Intent(contesto, FineNonDisturbare::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Chiamata all'ora scritta. Se intanto l'ora è stata spostata, o l'hai spento tu, non fa niente. */
    suspend fun finisci() {
        val fino = stato().fino
        if (fino == 0L || fino > telefono.adesso() + 1_000 || servizi.permessi.stato(Permesso.NON_DISTURBARE) != StatoPermesso.DATO) return
        metti(INTERRUPTION_FILTER_ALL)
        dimentica()
    }

    private companion object {
        const val FINE = "fine_non_disturbare"
    }
}

private suspend fun Context.finisciNonDisturbare() = servizi.aree.azioni.filterIsInstance<NonDisturbare>().forEach { it.finisci() }

internal class FineNonDisturbare : BroadcastReceiver() {
    override fun onReceive(contesto: Context, intento: Intent) {
        val attesa = goAsync()
        contesto.servizi.ambito.launch { try { contesto.finisciNonDisturbare() } finally { attesa.finish() } }
    }
}

internal class LavoroFineNonDisturbare(private val contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        contesto.finisciNonDisturbare()
        return Result.success()
    }
}
