package red.filo.app.aree.aggiornamenti

import android.app.Activity
import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.util.Log
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Modifier
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.text.DateFormat
import java.util.Date
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.json.JSONObject
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.VoceDiPagina.Posto
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.servizi

/** Le versioni nuove di Filo: da dove si leggono sta in patterns/android-esce-in-una-release-sua.md. */
object Aggiornamenti : Area {
    override val nome = "aggiornamenti"

    val AUTOMATICI = Impostazione.siNo("aggiornamenti.automatici", true)
    override val impostazioni = listOf(AUTOMATICI)

    /** Cosa è cambiato nella versione installata. */
    const val VERSIONE = "versione_di_filo"

    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(LaProposta.di(servizi))
    override fun azioni(servizi: Servizi): List<Azione> = listOf(AggiornamentiAutomatici(servizi))
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(AggiornaFraIRisultati)
    override fun vociDiPagina(servizi: Servizi) = vociDegliAggiornamenti(servizi, LaProposta.di(servizi))

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(VERSIONE) {
            val motore = Motore.di(servizi.contesto)
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                val testo = "Filo ${motore.nomeInstallata}\n\n${motore.novitaDiAdesso ?: NON_SO}"
                MessaggioDelFilo(CosaNelFilo.Nota(testo), menu = Menu("Filo ${motore.nomeInstallata}", voci = listOf(copia(servizi.contesto, testo))))
            }
        },
    )

    override fun avvia(servizi: Servizi) {
        val motore = Motore.di(servizi.contesto)
        (servizi.contesto.applicationContext as? Application)?.let { riprendiDopoIlPermesso(it, servizi, motore) }
        servizi.ambito.launch { diCosaECambiato(servizi, motore) }
        servizi.ambito.launch {
            servizi.impostazioni.flusso(AUTOMATICI).collect { acceso ->
                runCatching { if (acceso) GiroQuotidiano.accendi(servizi.contesto) else GiroQuotidiano.spegni(servizi.contesto) }
                    .onFailure { Log.w("Filo", "Il giro degli aggiornamenti non si programma", it) }
            }
        }
    }

    suspend fun diCosaECambiato(servizi: Servizi, motore: Motore) {
        runCatching {
            if (!motore.appenaAggiornata()) return
            val ora = "Ora hai Filo ${motore.nomeInstallata}"
            // Con gli automatici spenti Filo non chiede niente a nessuno.
            val novita = (if (servizi.impostazioni.leggi(AUTOMATICI)) motore.chiediNovita() else motore.novitaDiAdesso) ?: NON_SO
            servizi.filo.aggiungi(if (novita.length <= BREVE) CosaNelFilo.Nota("$ora. $novita") else CosaNelFilo.Gruppo("$ora: cosa cambia", 1, listOf(novita)))
            motore.detto()
        }.onFailure { Log.w("Filo", "Non si racconta la versione nuova", it) }
    }

    /** Si aspetta la finestra: da dietro Android non lascia aprire la sua conferma. */
    private fun riprendiDopoIlPermesso(app: Application, servizi: Servizi, motore: Motore) {
        if (!motore.aspettavaIlPermesso()) return
        app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityResumed(activity: Activity) {
                app.unregisterActivityLifecycleCallbacks(this)
                servizi.ambito.launch { LaProposta.di(servizi).riprendi() }
            }

            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {}
            override fun onActivityPaused(activity: Activity) {}
            override fun onActivityStopped(activity: Activity) {}
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {}
        })
    }

    const val NON_SO = "Non so cosa cambia in questa versione"
    private const val BREVE = 200
}

internal fun copia(contesto: Context, testo: String) =
    VoceDiMenu("Copia") { contesto.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Filo", testo)) }

/** Le tre righe in fondo alla pagina di Filo: la versione, il controllo a mano e l'interruttore. */
private fun vociDegliAggiornamenti(servizi: Servizi, proposta: LaProposta): List<VoceDiPagina> {
    val motore = proposta.motore
    val versione = "Filo ${motore.nomeInstallata}"
    return listOf(
        VoceDiPagina(
            Posto.AGGIORNAMENTI, "Versione", "La versione che hai su questo telefono. Tocca per leggere cosa è cambiato.",
            valore = flowOf(versione), menu = { listOf(copia(servizi.contesto, versione)) },
        ) { servizi.navigazione.apri(Aggiornamenti.VERSIONE) },
        VoceDiPagina(
            Posto.AGGIORNAMENTI, "Controlla adesso",
            "Cerca una versione nuova anche quando gli aggiornamenti automatici sono spenti, e ripropone quella che avevi mandato via.",
            valore = motore.frase,
            stato = { "Ultimo controllo: ${motore.controllato?.let { DateFormat.getDateTimeInstance(DateFormat.LONG, DateFormat.SHORT).format(Date(it)) } ?: "—"}" },
            prima = { PERCHE_IL_PERMESSO.takeIf { motore.toccaInstallare && !proposta.permesso } },
            alTocco = proposta::tocca,
        ),
        VoceDiPagina(
            Posto.AGGIORNAMENTI, "Aggiornamenti automatici",
            "Una volta al giorno Filo guarda se c'è una versione nuova e la scarica, solo sul Wi-Fi. Prima di installarla te lo chiede. Spento, non arrivano nemmeno le correzioni di sicurezza.",
            valore = servizi.impostazioni.flusso(Aggiornamenti.AUTOMATICI).map { if (it) "Acceso" else "Spento" },
        ) { proposta.automatici(!servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI)) },
    )
}

/** L'interruttore chiesto a parole, e il «Rimetti» di chi ha detto «Non dirmelo più» alla riga. */
class AggiornamentiAutomatici(private val servizi: Servizi) : Azione {
    override val nome = NOME
    override val descrizione = "Accende o spegne la ricerca automatica delle versioni nuove di Filo. Da spenta non arrivano nemmeno le correzioni di sicurezza"
    override val parametri = listOf(Parametro("accesi", "true per accenderla, false per spegnerla", Parametro.Tipo.SI_NO))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) =
        if (argomenti.optBoolean("accesi")) "Cercare da solo gli aggiornamenti di Filo" else "Non cercare più da solo gli aggiornamenti di Filo, nemmeno le correzioni di sicurezza"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        if (!argomenti.has("accesi")) return EsitoAzione.NonRiuscita("Non so se accendere o spegnere gli aggiornamenti")
        val accesi = argomenti.optBoolean("accesi")
        val prima = servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI)
        LaProposta.di(servizi).automatici(accesi)
        return EsitoAzione.Fatta(if (accesi) "Gli aggiornamenti di Filo si cercano da soli" else SPENTI, ricevuta = "$prima")
    }

    /** [ricevuta]: com'era l'interruttore, o la versione cercata a mano che non si voleva più. */
    override suspend fun annulla(ricevuta: String): Boolean {
        val proposta = LaProposta.di(servizi)
        ricevuta.toBooleanStrictOrNull()?.let(proposta::automatici) ?: proposta.motore.chiedi(ricevuta.toIntOrNull() ?: return false)
        return true
    }

    companion object {
        // Resta scritto nel filo: non si cambia.
        const val NOME = "aggiornamenti_automatici"
        const val SPENTI = "Non cerco più aggiornamenti di Filo da solo"
    }
}

/** «aggiorna Filo» scritto nella barra. */
private object AggiornaFraIRisultati : FonteDiRicerca {
    override val nome = "aggiornamenti"

    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(
        nome,
        listOf(
            VoceDiRicerca(
                nome, "aggiorna", TipoDiVoce.IMPOSTAZIONE, "Aggiorna Filo",
                parole = listOf("Aggiorna Filo", "versione di Filo", "aggiornamenti", "aggiornati", "novità di Filo").map { Parola(it, Origine.NOME) },
                apri = Apertura.Schermata(Navigazione.PAGINA_DI_FILO),
            ),
        ),
    )
}

/** Una volta al giorno, e solo dove i giga non si pagano. */
class GiroQuotidiano(contesto: Context, parametri: WorkerParameters) : CoroutineWorker(contesto, parametri) {
    override suspend fun doWork(): Result {
        // Acceso a mano fra un giro e l'altro: comanda l'interruttore, non la coda di Android.
        if (!applicationContext.servizi.impostazioni.flusso(Aggiornamenti.AUTOMATICI).first()) return Result.success()
        return if (Motore.di(applicationContext).cerca(aMano = false)) Result.success() else Result.retry()
    }

    companion object {
        private const val NOME = "aggiornamenti_giro"

        fun accendi(contesto: Context) {
            val dove = Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).build()
            WorkManager.getInstance(contesto).enqueueUniquePeriodicWork(
                NOME, ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<GiroQuotidiano>(1, TimeUnit.DAYS).setConstraints(dove).build(),
            )
        }

        fun spegni(contesto: Context) {
            WorkManager.getInstance(contesto).cancelUniqueWork(NOME)
        }
    }
}
