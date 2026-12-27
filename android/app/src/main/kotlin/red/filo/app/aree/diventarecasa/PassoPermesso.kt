package red.filo.app.aree.diventarecasa

import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.Process
import android.provider.Settings
import androidx.core.net.toUri
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Un permesso che si dà in una pagina di Android: prima si dice cosa toccare, poi si apre, e al ritorno si guarda com'è andata. */
internal class PassoPermesso(private val servizi: Servizi, private val permesso: Permesso, private val restrizioni: Restrizioni = Restrizioni(servizi.contesto)) {
    enum class Fase { PROPOSTA, GUIDA, BLOCCATA, SBLOCCO }

    private val fase = MutableStateFlow(Fase.PROPOSTA)
    val dato get() = servizi.permessi.stato(permesso) == StatoPermesso.DATO

    /** Nella riga, che ha posto per una cosa sola: ogni tocco porta alla frase dopo. */
    fun testo(proposta: String): Flow<String> = fase.map {
        when (it) {
            Fase.PROPOSTA -> proposta
            Fase.GUIDA -> "${permesso.guida} · Apri"
            Fase.BLOCCATA -> "${restrizioni.avviso(permesso)} · Sblocca"
            Fase.SBLOCCO -> "$SBLOCCA · Apri"
        }
    }

    suspend fun avanti() {
        when (fase.value) {
            Fase.PROPOSTA -> fase.value = Fase.GUIDA
            Fase.GUIDA -> chiedi()
            Fase.BLOCCATA -> fase.value = Fase.SBLOCCO
            Fase.SBLOCCO -> sblocca()
        }
    }

    /** Nella pagina di Filo, che ha posto per tutto: una spiegazione sola prima di uscire. */
    val guida: String?
        get() = when {
            dato -> if (permesso == Permesso.PERSONE) "Tocca Autorizzazioni, poi Contatti, e scegli «Non consentire»" else "Tocca Filo nell'elenco e spegni l'interruttore"
            bloccata -> "${restrizioni.avviso(permesso)}. $SBLOCCA. Poi torna qui e riprova."
            else -> permesso.guida
        }

    private val bloccata get() = fase.value == Fase.BLOCCATA || fase.value == Fase.SBLOCCO

    suspend fun cambia() = when {
        dato -> Ritorni.dopo { apriLaPrima(servizi.contesto, paginaPerSpegnere() + schedaDiFilo(servizi.contesto)) }
        bloccata -> sblocca()
        else -> chiedi()
    }

    suspend fun chiedi() {
        val esito = servizi.permessi.chiedi(permesso)
        fase.value = if (esito != StatoPermesso.DATO && restrizioni.stato(permesso) != Restrizioni.Stato.LIBERA) Fase.BLOCCATA else Fase.PROPOSTA
        Ritorni.segna()
    }

    private suspend fun sblocca() {
        Ritorni.dopo { apriLaPrima(servizi.contesto, listOf(schedaDiFilo(servizi.contesto))) }
        fase.value = Fase.GUIDA
    }

    private fun paginaPerSpegnere() = when (permesso) {
        Permesso.NOTIFICHE -> listOf(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        Permesso.USO_DELLE_APP -> listOf(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        else -> emptyList()
    }

    private companion object {
        const val SBLOCCA = "Tocca i tre puntini in alto a destra, poi «Consenti impostazioni con restrizioni»"
    }
}

internal fun schedaDiFilo(contesto: Context) = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${contesto.packageName}".toUri())

/**
 * Android recente tiene grigie alcune voci per le app installate da un file, finché non si toccano i tre puntini della loro
 * scheda. Quei tre puntini compaiono solo dopo un primo tentativo: per questo se ne parla dopo, e mai prima.
 */
internal class Restrizioni(private val contesto: Context) {
    enum class Stato { LIBERA, FORSE, BLOCCATA }

    fun stato(permesso: Permesso): Stato {
        val da = when (permesso) {
            Permesso.NOTIFICHE -> 33
            Permesso.USO_DELLE_APP -> 35
            else -> return Stato.LIBERA
        }
        if (Build.VERSION.SDK_INT < da) return Stato.LIBERA
        return when (scritta()) {
            AppOpsManager.MODE_ERRORED, AppOpsManager.MODE_IGNORED -> Stato.BLOCCATA
            AppOpsManager.MODE_ALLOWED -> Stato.LIBERA
            else -> if (daUnFile()) Stato.FORSE else Stato.LIBERA
        }
    }

    fun avviso(permesso: Permesso) = if (stato(permesso) == Stato.FORSE) "Forse Android tiene bloccata questa voce" else "Android tiene bloccata questa voce"

    /** Dove il blocco sta scritto. Molti telefoni non lo lasciano leggere a un'app: allora decide da dove è arrivata Filo. */
    @Suppress("DEPRECATION")
    private fun scritta(): Int? = runCatching {
        contesto.getSystemService(AppOpsManager::class.java).checkOpNoThrow("android:access_restricted_settings", Process.myUid(), contesto.packageName)
    }.getOrNull()

    private fun daUnFile(): Boolean = Build.VERSION.SDK_INT >= 33 && runCatching {
        val da = contesto.packageManager.getInstallSourceInfo(contesto.packageName)
        da.packageSource == PackageInstaller.PACKAGE_SOURCE_LOCAL_FILE || da.packageSource == PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE ||
            // Aggiornata da sé: la prima volta era un file, e il blocco è rimasto.
            da.installingPackageName == contesto.packageName
    }.getOrDefault(false)
}
