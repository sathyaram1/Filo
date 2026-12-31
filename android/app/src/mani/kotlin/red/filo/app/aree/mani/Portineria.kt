package red.filo.app.aree.mani

import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.core.net.toUri
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterNotNull
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.EsitoApertura
import red.filo.app.comune.contratti.Impostazione

/** Le app del telefono viste da qui, e cosa Filo può farci. */
internal class Portineria(private val servizi: Servizi, private val regole: Regole) : Portiere {
    data class Riga(val app: AppInstallata, val giudizio: Giudizio)

    private val pacchi get() = servizi.contesto.packageManager

    /** Su ogni marca le pagine di sicurezza hanno un nome loro: si chiede ad Android chi le apre. */
    private val fisse: Set<String> by lazy {
        listOf(
            Intent(Settings.ACTION_SETTINGS), Intent(Settings.ACTION_SECURITY_SETTINGS), Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS), Intent("android.content.pm.action.REQUEST_PERMISSIONS"),
            Intent(Intent.ACTION_VIEW).setDataAndType("content://filo/app.apk".toUri(), "application/vnd.android.package-archive"),
        ).flatMapTo(mutableSetOf()) { i -> runCatching { pacchi.queryIntentActivities(i, PackageManager.MATCH_SYSTEM_ONLY).map { it.activityInfo.packageName } }.getOrDefault(emptyList()) }
    }

    private fun leggi(testo: String): Map<String, Scelta> = runCatching {
        JSONObject(testo).let { o -> o.keys().asSequence().mapNotNull { p -> Scelta.entries.find { it.name == o.getString(p) }?.let { p to it } }.toMap() }
    }.getOrDefault(emptyMap())

    private fun app(pacchetto: String) = servizi.app.tutte.value.orEmpty().filter { it.pacchetto == pacchetto }

    override fun nome(pacchetto: String) = app(pacchetto).firstOrNull()?.nome
        ?: runCatching { pacchi.getApplicationLabel(pacchi.getApplicationInfo(pacchetto, 0)).toString() }.getOrNull() ?: if (pacchetto == "com.android.systemui") "Android" else pacchetto

    override fun giudizio(pacchetto: String) = giudica(pacchetto, nome(pacchetto), app(pacchetto).any { it.lavoro }, leggi(servizi.impostazioni.leggi(SCELTE)))

    /** Quale delle due copie sia davanti, la personale o quella di lavoro, Android non lo dice: basta che una sia di lavoro. */
    private fun giudica(pacchetto: String, nome: String, lavoro: Boolean, scelte: Map<String, Scelta>) = regole.giudica(pacchetto, nome, servizi.contesto.packageName, lavoro, scelte, fisse)

    /** Quella delle impostazioni, che Android usa per un attimo all'avvio, dichiara una priorità negativa e non conta. */
    override fun casa(pacchetto: String) = pacchetto == servizi.contesto.packageName ||
        runCatching { pacchi.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0).any { it.activityInfo.packageName == pacchetto && it.priority >= 0 } }.getOrDefault(false)

    override fun scegli(pacchetto: String, scelta: Scelta) {
        val nuove = leggi(servizi.impostazioni.leggi(SCELTE)) + (pacchetto to scelta)
        servizi.impostazioni.scrivi(SCELTE, JSONObject(nuove.mapValues { it.value.name }).toString())
    }

    fun apri(pacchetto: String): Boolean {
        val quale = app(pacchetto).let { a -> a.find { it.profilo == null } ?: a.firstOrNull() } ?: return false
        return servizi.app.apri(quale) == EsitoApertura.APERTA
    }

    /** Prima quelle già scelte, poi le altre, in fondo le «mai» fisse. Ogni app una volta sola. */
    val righe: Flow<List<Riga>> = combine(servizi.app.tutte.filterNotNull(), servizi.impostazioni.flusso(SCELTE)) { app, testo ->
        val scelte = leggi(testo)
        app.groupBy { it.pacchetto }.map { (pacchetto, stesse) -> (stesse.find { it.profilo == null } ?: stesse.first()).let { Riga(it, giudica(pacchetto, it.nome, stesse.any { s -> s.lavoro }, scelte)) } }
            .sortedWith(compareBy<Riga> { if (it.giudizio.fissa) 2 else if (it.app.pacchetto in scelte) 0 else 1 }.thenBy(String.CASE_INSENSITIVE_ORDER) { it.app.nome })
    }

    companion object {
        /** Pacchetto e scelta, in JSON. Non esce col file dei dati: un file non deve poter aprire un'app a Filo. */
        val SCELTE = Impostazione.testo("mani.app", segreta = true)
    }
}
