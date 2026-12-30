package red.filo.app.aree.voce

import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.senzaSegni
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu

/** «Ascolta» sotto la risposta di chi ha chiesto a voce: mai da solo, perché Filo non sa chi c'è accanto. */
@OptIn(ExperimentalCoroutinesApi::class)
internal class Lettore(private val servizi: Servizi, private val parlante: Parlante, private val cassetto: Cassetto) {
    /** L'evento che si sta leggendo. */
    private val legge = MutableStateFlow<Long?>(null)
    private var corrente: Job? = null

    /** La voce di ogni risposta: la lingua si riconosce dalle prime parole, e non si ricomincia a ogni parola che arriva. */
    private val voci = ConcurrentHashMap<Long, String>()

    private val leggibili: Flow<List<Long>> = cassetto.aVoce.flatMapLatest { chieste ->
        if (chieste.isEmpty()) return@flatMapLatest flowOf(emptyList())
        val quali = chieste.toSet()
        servizi.filo.flusso().mapLatest { eventi ->
            eventi.filter { e -> (e.cosa as? CosaNelFilo.Risposta)?.let { it.domanda in quali && it.testo.isNotBlank() } == true }
                .filter { voce(it.id, it.cosa as CosaNelFilo.Risposta) != null }.map { it.id }
        }
    }.flowOn(Dispatchers.Default)

    val sotto: Flow<Map<Long, SottoIlMessaggio>> = combine(leggibili, legge) { quali, adesso ->
        quali.associateWith { id ->
            SottoIlMessaggio(
                risposte = listOf(if (id == adesso) VoceDiMenu("Ferma") { ferma() } else VoceDiMenu("Ascolta") { leggi(id) }),
                voci = listOf(VoceDiMenu("Più lenta") { cambia(-PASSO) }, VoceDiMenu("Più veloce") { cambia(PASSO) }),
            )
        }
    }

    private suspend fun voce(id: Long, r: CosaNelFilo.Risposta): String? {
        voci[id]?.let { return it }
        val testo = perVoce(r.testo)
        // Da due parole la lingua non si capisce.
        if (!r.finita && testo.length < 25) return null
        return parlante.voceDi(testo)?.also { voci[id] = it }
    }

    /** Vale dalla frase dopo. */
    private fun cambia(quanto: Int) { servizi.impostazioni.scrivi(VELOCITA, servizi.impostazioni.leggi(VELOCITA) + quanto) }

    @Synchronized
    fun ferma() {
        corrente?.cancel()
        corrente = null
        legge.value = null
    }

    @Synchronized
    private fun leggi(id: Long) {
        ferma()
        legge.value = id
        corrente = servizi.ambito.launch {
            try {
                parlante.daSolo { diTutto(id) }
            } finally {
                legge.compareAndSet(id, null)
            }
        }
    }

    /** La risposta può ancora arrivare: si dicono le frasi intere, e si aspetta la prossima. */
    private suspend fun diTutto(id: Long) {
        var dette = 0
        while (true) {
            val r = servizi.filo.leggi(id)?.cosa as? CosaNelFilo.Risposta ?: return
            val voce = voce(id, r) ?: return
            val frasi = frasi(perVoce(r.testo), r.finita)
            when {
                dette < frasi.size -> parlante.di(frasi[dette++], voce, servizi.impostazioni.leggi(VELOCITA))
                r.finita -> return
                else -> delay(150)
            }
        }
    }

    private companion object {
        const val PASSO = 25
    }
}

/** Le parole, senza i segni che danno forma al testo e senza indirizzi. */
internal fun perVoce(testo: String): String =
    senzaSegni(testo).replace(Regex("""\(?\bhttps?://\S+"""), "").replace(Regex("[ \\t]+"), " ").trim()

/** Le frasi una per una: di un testo che cresce, l'ultima si dice quando è intera. */
internal fun frasi(testo: String, finito: Boolean): List<String> {
    val tutte = testo.split(Regex("""(?<=[.!?…;:])\s+|\n+"""))
    return (if (finito) tutte else tutte.dropLast(1)).map { it.trim() }.filter { f -> f.any(Char::isLetterOrDigit) }
}
