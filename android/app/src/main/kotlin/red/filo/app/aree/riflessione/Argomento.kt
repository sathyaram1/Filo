package red.filo.app.aree.riflessione

import android.content.Context
import android.util.Log
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.PER_IL_PLAY_STORE
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Dichiarazione
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Rientro

/** Ciò che un argomento può leggere. Il codice sa soltanto portarglielo: cosa farne sta scritto nell'argomento. */
internal enum class Fonte { RICERCHE, APP, CORREZIONI }

/**
 * Un argomento è un testo, `assets/riflessione/<nome>.txt`: in testa cosa legge e come si presenta nella pagina di Filo, sotto
 * le righe col trattino le istruzioni per il modello. Uno nuovo è un file in più.
 */
internal class Argomento(
    val nome: String,
    val titolo: String,
    val fonti: List<Fonte>,
    /** Cosa manda fuori: completa «Manda ad Anthropic…». */
    val esce: String,
    val spiegazione: String,
    /** Come si chiama spegnerlo, dove se ne possono spegnere due. */
    val smetti: String,
    /** Ciò che si legge dopo averlo spento. */
    val spento: String,
    val istruzioni: String,
) {
    val dalleNotifiche get() = Fonte.CORREZIONI in fonti

    companion object {
        private const val CARTELLA = "riflessione"

        /** Uno scritto male tace: letto a metà potrebbe mandare fuori ciò che non dice. */
        fun tutti(contesto: Context): List<Argomento> = contesto.assets.list(CARTELLA).orEmpty().filter { it.endsWith(".txt") }.mapNotNull { file ->
            runCatching { daTesto(file.removeSuffix(".txt"), contesto.assets.open("$CARTELLA/$file").bufferedReader().use { it.readText() }) }
                .onFailure { Log.w("Filo", "Argomento $file non letto", it) }.getOrNull()
        }.sortedBy { it.fonti.first() }

        fun daTesto(nome: String, testo: String): Argomento {
            val righe = testo.lines()
            val taglio = righe.indexOf("---")
            require(taglio > 0) { "manca la riga che separa l'intestazione" }
            val testa = righe.take(taglio).filter { it.isNotBlank() }.associate { it.substringBefore(':').trim() to it.substringAfter(':').trim() }
            fun campo(quale: String) = requireNotNull(testa[quale]?.takeIf { it.isNotEmpty() }) { "manca «$quale»" }
            return Argomento(
                nome, campo("titolo"), campo("fonti").split(',').map { Fonte.valueOf(it.trim().uppercase()) }, campo("esce"), campo("spiegazione"),
                campo("smetti"), campo("spento"), righe.drop(taglio + 1).joinToString("\n").trim(),
            )
        }
    }
}

/** Manda fuori cose che nessuno ha scritto a Filo: il Play Store vuole un sì prima, e lì parte spenta. */
internal val ACCESA = Impostazione.siNo("riflessione.accesa", !PER_IL_PLAY_STORE, Rientro.DA_RIACCENDERE)

/** I nomi degli argomenti spenti, con le virgole: uno che nasce dopo parte acceso, come l'interruttore generale. */
internal val SPENTI = Impostazione.testo("riflessione.spenti")
internal val MODELLO = Impostazione.testo("riflessione.modello", "OPUS")

internal fun String.nomi() = split(',').filter { it.isNotBlank() }.toSet()

/** Quelli che possono lavorare: quello delle notifiche c'è solo a filtro acceso. */
internal fun Servizi.argomentiPossibili(tutti: List<Argomento>): Flow<List<Argomento>> =
    (aree.correzioni?.acceso ?: flowOf(false)).let { filtro -> combine(filtro, flowOf(tutti)) { acceso, quali -> quali.filter { acceso || !it.dalleNotifiche } } }

/** Quelli che lavorano adesso. */
internal fun Servizi.argomentiAccesi(tutti: List<Argomento>): Flow<List<Argomento>> =
    combine(argomentiPossibili(tutti), impostazioni.flusso(ACCESA), impostazioni.flusso(SPENTI)) { possibili, accesa, spenti ->
        if (accesa) possibili.filter { it.nome !in spenti.nomi() } else emptyList()
    }

/**
 * Accende o spegne un argomento, o tutto se [argomento] è nullo. Accenderne uno riaccende anche il generale, o non farebbe
 * niente: gli altri, che erano spenti con lui, restano spenti.
 */
internal fun Servizi.accendi(acceso: Boolean, argomento: String? = null) {
    if (argomento != null) {
        val spenti = if (acceso && !impostazioni.leggi(ACCESA)) Argomento.tutti(contesto).map { it.nome }.toSet() else impostazioni.leggi(SPENTI).nomi()
        impostazioni.scrivi(SPENTI, (if (acceso) spenti - argomento else spenti + argomento).joinToString(","))
    }
    if (argomento == null || acceso) impostazioni.scrivi(ACCESA, acceso)
}

/** [accendi], detto prima cosa uscirà dal telefono. → falso se la risposta è «Non ora», e non cambia niente. */
internal suspend fun Servizi.accendiSeAccetta(argomento: String? = null): Boolean {
    val spenti = impostazioni.leggi(SPENTI).nomi()
    val quali = argomentiPossibili(Argomento.tutti(contesto)).first().filter { if (argomento == null) it.nome !in spenti else it.nome == argomento }
    val testo = "Di notte, col telefono in carica, Filo manda ad Anthropic ${quali.joinToString(", e ") { it.esce }}. Serve a imparare come cerchi. La mattina leggi nel filo cosa ha imparato, e ogni cosa si annulla."
    if (quali.isNotEmpty() && !permessi.accetta(Dichiarazione("Filo impara di notte", testo))) return false
    accendi(true, argomento)
    return true
}
