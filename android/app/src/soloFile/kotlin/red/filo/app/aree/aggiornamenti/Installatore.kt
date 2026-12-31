package red.filo.app.aree.aggiornamenti

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.IntentCompat
import java.io.File
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Consegna ad Android la versione pronta. Da lì in poi decide l'utente, nella conferma del telefono. */
suspend fun installa(contesto: Context, motore: Motore) {
    if (!motore.preparo()) return
    val file = motore.daInstallare() ?: return motore.consegnata()
    try {
        withContext(Dispatchers.IO) { consegna(contesto, file) }
    } catch (e: CancellationException) {
        motore.consegnata()
        throw e
    } catch (e: IOException) {
        Log.w("Filo", "La versione nuova non si consegna ad Android", e)
        motore.nonInstallata("il telefono non ha preso il file, forse non c'è abbastanza spazio")
    } catch (e: RuntimeException) {
        // SecurityException e IllegalState: il permesso tolto nel frattempo, o un telefono che vieta le installazioni.
        Log.w("Filo", "Android non prende la versione nuova", e)
        motore.nonInstallata("il telefono non lascia installare app a Filo")
    }
}

private fun consegna(contesto: Context, file: File) {
    val android = contesto.packageManager.packageInstaller
    // Quelle lasciate a metà tengono occupato lo spazio di una versione intera.
    android.mySessions.forEach { runCatching { android.abandonSession(it.sessionId) } }
    val come = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
        setAppPackageName(contesto.packageName)
        setSize(file.length())
        setInstallReason(PackageManager.INSTALL_REASON_USER)
        // Dalla seconda volta Android potrebbe saltare la conferma: la richiesta è che ci sia sempre.
        if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
    }
    val numero = android.createSession(come)
    try {
        android.openSession(numero).use { s ->
            s.openWrite("filo", 0, file.length()).use { a ->
                file.inputStream().use { it.copyTo(a) }
                s.fsync(a)
            }
            // Mutabile perché l'esito ce lo scrive Android; il destinatario è fisso, ed è chiuso alle altre app.
            val mutabile = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            val esito = Intent(contesto, EsitoInstallazione::class.java).setAction(EsitoInstallazione.ESITO)
            s.commit(PendingIntent.getBroadcast(contesto, 0, esito, PendingIntent.FLAG_UPDATE_CURRENT or mutabile).intentSender)
        }
    } catch (e: Exception) {
        runCatching { android.abandonSession(numero) }
        throw e
    }
}

/**
 * Cosa ha detto Android dell'installazione. Arriva qui anche «Filo è stato aggiornato», che non chiede niente: basta a far
 * ripartire il programma, e con lui le notifiche e la riga nel filo, anche dove Filo non è la casa.
 */
class EsitoInstallazione(private val di: (Context) -> Motore = { Motore.di(it) }) : BroadcastReceiver() {
    override fun onReceive(contesto: Context, intento: Intent) {
        diag(contesto, intento)
        if (intento.action != ESITO) return
        val motore = di(contesto)
        val stato = intento.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        Log.i("Filo", "Installazione: $stato ${intento.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        if (stato == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            val conferma = IntentCompat.getParcelableExtra(intento, Intent.EXTRA_INTENT, Intent::class.java)
            val aperta = conferma != null && runCatching { contesto.startActivity(conferma.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
            if (aperta) return motore.consegnata()
        }
        val perche = causa(stato) ?: return motore.consegnata()
        val finito = goAsync()
        CoroutineScope(Dispatchers.Default).launch {
            try {
                motore.nonInstallata(perche, rovinata = stato == PackageInstaller.STATUS_FAILURE_INVALID)
            } finally {
                finito?.finish()
            }
        }
    }

    private fun diag(contesto: Context, intento: Intent) {
        val modo = android.provider.Settings.Global.getInt(contesto.contentResolver, "filo_diag", 0)
        val stato = intento.getIntExtra(PackageInstaller.EXTRA_STATUS, 99)
        Log.i("Filo", "DIAG $modo ${intento.action} $stato")
        val ora = (modo == 1 && intento.action == Intent.ACTION_MY_PACKAGE_REPLACED) || (modo == 2 && stato == PackageInstaller.STATUS_SUCCESS)
        if (!ora) return
        val esito = runCatching { contesto.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        Log.i("Filo", "DIAG lanciata la casa: $esito")
    }

    companion object {
        const val ESITO = "red.filo.app.ESITO_INSTALLAZIONE"

        /** Nullo: non c'è niente da dire. Chi chiude la conferma lo sa già. */
        fun causa(stato: Int): String? = when (stato) {
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> null
            PackageInstaller.STATUS_PENDING_USER_ACTION -> "la conferma di Android non si è aperta"
            PackageInstaller.STATUS_FAILURE_STORAGE -> "non c'è abbastanza spazio"
            PackageInstaller.STATUS_FAILURE_BLOCKED -> "il telefono lo ha bloccato"
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "non è fatto per questo telefono"
            PackageInstaller.STATUS_FAILURE_CONFLICT -> "non va d'accordo col Filo che hai"
            PackageInstaller.STATUS_FAILURE_INVALID -> "il file era rovinato"
            else -> "il telefono non ha detto perché"
        }
    }
}
