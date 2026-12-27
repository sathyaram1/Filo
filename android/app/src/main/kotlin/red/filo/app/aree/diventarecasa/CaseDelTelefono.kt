package red.filo.app.aree.diventarecasa

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.provider.Settings
import red.filo.app.comune.Componente
import red.filo.app.comune.ComponentiAndroid

/**
 * Le altre case installate, e come si torna alla loro. La usa anche la casa di riserva: niente servizi, niente archivio.
 * Android non lascia dare il ruolo a un'altra app: Filo può solo smettere di essere una casa, o aprire la pagina dove si sceglie.
 */
class CaseDelTelefono(private val contesto: Context) {
    data class Casa(val pacchetto: String, val nome: String)

    private val ricordata = contesto.getSharedPreferences("casa_di_prima", Context.MODE_PRIVATE)
    private val gestore = contesto.packageManager
    private val casa = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)

    // Quella di riserva di Android, dentro le impostazioni, ha una precedenza negativa: non è una casa da usare.
    fun altre(): List<Casa> = gestore.queryIntentActivities(casa, PackageManager.MATCH_DEFAULT_ONLY)
        .filter { it.activityInfo.packageName != contesto.packageName && it.priority >= 0 }
        .distinctBy { it.activityInfo.packageName }.map { it.casa() }

    /** Nulla se Android chiederebbe quale usare. */
    fun attuale(): Casa? = gestore.resolveActivity(casa, PackageManager.MATCH_DEFAULT_ONLY)?.casa()
        ?.takeIf { it.pacchetto == contesto.packageName || it in altre() }

    private fun ResolveInfo.casa() = Casa(activityInfo.packageName, runCatching { loadLabel(gestore).toString() }.getOrDefault(activityInfo.packageName))

    /** Un attimo prima di chiedere il ruolo: dopo, chi c'era non si sa più. */
    fun ricorda() {
        attuale()?.takeIf { it.pacchetto != contesto.packageName }?.let { ricordata.edit().putString("pacchetto", it.pacchetto).apply() }
    }

    /** Cosa toccare nella pagina di Android, quando la scelta la vuole lui. Nullo se Filo può farlo da sé. */
    fun daScegliere(): String? {
        val altre = altre()
        if (altre.size == 1) return null
        val diPrima = ricordata.getString("pacchetto", null)
        val prima = altre.find { it.pacchetto == diPrima }
        return when {
            prima != null -> "Android ti fa scegliere la casa: tocca ${prima.nome}"
            altre.isEmpty() -> "Su questo telefono non trovo un'altra casa: guarda in questa pagina di Android"
            else -> (if (diPrima != null) "La casa di prima non c'è più. Scegline una: " else "Android ti fa scegliere la casa: ") + altre.joinToString(", ") { it.nome }
        }
    }

    /** Con una casa sola, tolto il tasto casa di Filo Android ci torna da sé, un paio di secondi dopo. */
    fun restituisci() = if (daScegliere() == null) ComponentiAndroid(contesto).spegni(Componente.CASA) else apriLaScelta()

    private fun apriLaScelta() {
        apriLaPrima(contesto, listOf(Intent(Settings.ACTION_HOME_SETTINGS), Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS), Intent(Settings.ACTION_SETTINGS)))
    }

    /** Come premere il tasto casa. */
    fun vaiAllaCasa() = contesto.startActivity(Intent(casa).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

/** La prima di queste pagine che il telefono ha: non tutti le hanno tutte. */
internal fun apriLaPrima(contesto: Context, pagine: List<Intent>): Boolean =
    pagine.any { runCatching { contesto.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess }
