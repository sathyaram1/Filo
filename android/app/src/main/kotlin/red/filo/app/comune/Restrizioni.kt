package red.filo.app.comune

import android.app.AppOpsManager
import android.content.Context
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.Process

/**
 * Android recente tiene grigie alcune voci per le app installate da un file, finché non si toccano i tre puntini della loro
 * scheda. Quei tre puntini compaiono solo dopo un primo tentativo: per questo se ne parla dopo, e mai prima.
 */
internal class Restrizioni(private val contesto: Context) {
    enum class Stato { LIBERA, FORSE, BLOCCATA }

    /** [da]: la versione di Android che ha cominciato a bloccare quella voce. */
    fun stato(da: Int): Stato {
        if (Build.VERSION.SDK_INT < da) return Stato.LIBERA
        return when (scritta()) {
            AppOpsManager.MODE_ERRORED, AppOpsManager.MODE_IGNORED -> Stato.BLOCCATA
            AppOpsManager.MODE_ALLOWED -> Stato.LIBERA
            else -> if (daUnFile()) Stato.FORSE else Stato.LIBERA
        }
    }

    fun avviso(da: Int) = if (stato(da) == Stato.FORSE) "Forse Android tiene bloccata questa voce" else "Android tiene bloccata questa voce"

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

    companion object {
        const val SBLOCCA = "Tocca i tre puntini in alto a destra, poi «Consenti impostazioni con restrizioni»"
    }
}
