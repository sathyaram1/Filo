package red.filo.app.aree.azioni

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import androidx.core.net.toUri
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Seguito

internal data class App(val nome: String, val pacchetto: String, val attivita: String) {
    val chiave get() = "app $pacchetto/$attivita"
}

/** Le app con un'icona. Leggerne i nomi costa mezzo secondo, quindi si tengono finché Android non dice che sono cambiate. */
internal class AppInstallate(private val telefono: Telefono) {
    private class Lette(val app: List<App>, val punto: Int, val lingua: Locale)

    private val unoAllaVolta = Mutex()
    private var lette: Lette? = null

    suspend fun tutte(): List<App> = unoAllaVolta.withLock {
        val android = telefono.contesto.packageManager
        val lingua = Locale.getDefault()
        lette?.let { if (it.lingua == lingua && android.getChangedPackages(it.punto) == null) return@withLock it.app }
        withContext(Dispatchers.IO) {
            val punto = android.getChangedPackages(0)?.sequenceNumber ?: 0
            val app = android.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                .filter { it.activityInfo.packageName != telefono.contesto.packageName }
                .map { App(it.loadLabel(android).toString(), it.activityInfo.packageName, it.activityInfo.name) }
            lette = Lette(app, punto, lingua)
            app
        }
    }

    /** Quelle che si chiamano proprio così, o che l'utente ha imparato a Filo a chiamare così. */
    suspend fun chiamate(detto: String): List<App> {
        val cercata = chiave(detto).ifEmpty { return emptyList() }
        val app = tutte()
        return app.filter { chiave(it.nome) == cercata }.ifEmpty {
            val imparate = telefono.servizi.ricerca.leggi().filter { v -> v.parole.any { it.origine != Origine.NOME && chiave(it.testo) == cercata } }
                .mapNotNull { (it.apri as? Apertura.App)?.pacchetto }
            app.filter { it.pacchetto in imparate }
        }
    }

    /** Solo un nome lungo: fra due corti una lettera cambia l'app. */
    suspend fun storpiate(detto: String): List<App> = chiave(detto).let { d -> tutte().filter { chiave(it.nome).length >= 6 && storpiata(d, chiave(it.nome)) } }

    suspend fun cerca(detto: String): List<App> {
        val parole = chiave(detto).split(" ").filter { it.isNotEmpty() }
        return chiamate(detto).ifEmpty { storpiate(detto) }.ifEmpty {
            tutte().filter { app -> parole.isNotEmpty() && chiave(app.nome).split(" ").let { sue -> parole.all { p -> sue.any { it == p || p.length >= 3 && it.startsWith(p) } } } }
        }
    }
}

/** Fra gli argomenti di `apri_app`: cerca il nome nel negozio invece che nel telefono. */
internal const val NEL_NEGOZIO = "_nel_negozio"

internal class ApriApp(telefono: Telefono, private val installate: AppInstallate) : AzioneDelTelefono(telefono) {
    override val nome = "apri_app"
    override val descrizione = "Apre un'app del telefono. La apre soltanto: dentro non fa niente."
    override val parametri = listOf(Parametro("nome", "Il nome dell'app, come lo dice l'utente"))
    override val costo = Costo.SI_DISFA

    private val uso = Uso(telefono)

    override suspend fun anteprima(argomenti: JSONObject): Anteprima? {
        val detto = argomenti.testo("nome") ?: return null
        val app = if (argomenti.has(SCELTA)) emptyList() else installate.cerca(detto)
        return Anteprima("Aprire ${app.singleOrNull()?.nome ?: detto}", "Apri", argomenti)
    }

    override suspend fun fai(argomenti: JSONObject): EsitoAzione {
        val detto = argomenti.testo("nome") ?: return EsitoAzione.NonRiuscita("Quale app? Scrivi il suo nome")
        if (argomenti.siNo(NEL_NEGOZIO) == true) return nelNegozio(detto)
        val trovate = installate.cerca(detto)
        val cambia = argomenti.siNo(CAMBIA) == true
        val scelta = argomenti.testo(SCELTA)?.let { s -> installate.tutte().find { it.chiave == s } }
            ?: if (cambia && trovate.size > 1) null else trovate.piuUsato(::quanto)
        if (scelta == null) {
            if (trovate.isEmpty()) return EsitoAzione.NonRiuscita("Su questo telefono non trovo $detto", listOf(argomenti.seguito("Cerca nel negozio", NEL_NEGOZIO to true, resta = true)))
            val altre = trovate.filterNot { it.chiave == argomenti.testo(AL_POSTO_DI) }.take(TANTE)
            val doppie = altre.groupBy { it.nome }.filterValues { it.size > 1 }.keys
            return EsitoAzione.NonRiuscita(
                "Quale $detto?",
                altre.map { Seguito(if (it.nome in doppie) "${it.nome} (${it.pacchetto})" else it.nome, nome, argomenti.con(SCELTA to it.chiave, CAMBIA to null).toString()) },
                daScegliere = true,
            )
        }
        val intento = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(ComponentName(scelta.pacchetto, scelta.attivita))
            .addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        telefono.apri(intento) ?: return EsitoAzione.NonRiuscita("${scelta.nome} non si è aperta")
        if (argomenti.siNo(RIAPRI) != true) {
            argomenti.testo(AL_POSTO_DI)?.let { uso.segna(it, gesto = Gesto.SBAGLIATA) }
            uso.segna(scelta.chiave)
        }
        val fissa = argomenti.con(SCELTA to scelta.chiave, AL_POSTO_DI to null, CAMBIA to null)
        val riapri = fissa.seguito("Apri", RIAPRI to true, resta = true)
        val altre = if (trovate.size > 1) listOf(fissa.seguito("Cambia", CAMBIA to true, AL_POSTO_DI to scelta.chiave, SCELTA to null)) else emptyList()
        return EsitoAzione.Fatta("Aperta ${scelta.nome}", tocco = riapri, seguiti = altre + riapri)
    }

    private suspend fun quanto(app: App): Int =
        uso.di(app.chiave) + servizi.archivio.uso().da(telefono.adesso() - UN_MESE).count { it.pacchetto == app.pacchetto }

    private suspend fun nelNegozio(detto: String): EsitoAzione {
        val cosa = Uri.encode(detto)
        val aperto = telefono.apri(
            Intent(Intent.ACTION_VIEW, "market://search?q=$cosa&c=apps".toUri()),
            Intent(Intent.ACTION_VIEW, "https://play.google.com/store/search?c=apps&q=$cosa".toUri()),
        )
        return if (aperto == null) EsitoAzione.NonRiuscita("Su questo telefono non c'è un negozio di app") else EsitoAzione.Fatta("Cercato «$detto» nel negozio di app")
    }

    private companion object {
        const val SCELTA = "_scelta"
        const val CAMBIA = "_cambia"
        const val RIAPRI = "_riapri"
        const val AL_POSTO_DI = "_al_posto_di"
        const val TANTE = 8
        const val UN_MESE = 30L * 24 * 60 * 60 * 1000
    }
}
