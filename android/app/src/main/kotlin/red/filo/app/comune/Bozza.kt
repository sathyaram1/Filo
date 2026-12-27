package red.filo.app.comune

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.archivio.lasciateDaTesto
import red.filo.app.comune.archivio.lasciateInTesto
import red.filo.app.comune.contratti.Allegato

/**
 * Ciò che sta nella barra adesso. È una sola per tutta l'app: una cosa condivisa da un'altra app, trascinata o scelta con
 * «Chiedi a Filo» arriva qui, dovunque sia la barra che si vede.
 */
class Bozza(iniziale: Contenuto = Contenuto(), lasciate: List<Lasciata> = emptyList(), private val adesso: () -> Long = System::currentTimeMillis) {
    data class Contenuto(val testo: String = "", val allegati: List<Allegato> = emptyList()) {
        val vuoto get() = testo.isBlank() && allegati.isEmpty()
    }

    /** Una frase rimasta a metà quando si è usciti da Filo. */
    data class Lasciata(val quando: Long, val contenuto: Contenuto)

    private val _contenuto = MutableStateFlow(iniziale)
    val contenuto: StateFlow<Contenuto> = _contenuto.asStateFlow()

    private val _lasciate = MutableStateFlow(lasciate)

    /** Dalla più nuova. */
    val lasciate: StateFlow<List<Lasciata>> = _lasciate.asStateFlow()

    fun scrivi(testo: String) = _contenuto.update { it.copy(testo = testo) }

    fun allega(allegato: Allegato) = _contenuto.update { if (allegato in it.allegati) it else it.copy(allegati = it.allegati + allegato) }

    fun togli(allegato: Allegato) = _contenuto.update { it.copy(allegati = it.allegati - allegato) }

    /** La svuota e dà ciò che c'era: chi manda la domanda la prende in un colpo solo, e due tocchi non la mandano due volte. */
    fun prendi(): Contenuto {
        while (true) {
            val com = _contenuto.value
            if (_contenuto.compareAndSet(com, Contenuto())) return com
        }
    }

    /** Si esce da Filo: la barra torna vuota, e ciò che c'era scritto si ritrova fra le [lasciate]. */
    fun mettiDaParte() {
        val com = prendi()
        if (!com.vuoto) rimetti(Lasciata(adesso(), com))
    }

    /** Torna nella barra. Ciò che nel frattempo ci si era scritto prende il suo posto fra le [lasciate]. */
    fun riprendi(lasciata: Lasciata) {
        scorda(lasciata)
        mettiDaParte()
        _contenuto.value = lasciata.contenuto
    }

    fun scorda(lasciata: Lasciata) = _lasciate.update { it - lasciata }

    /** Una frase appena scordata, dov'era. */
    fun rimetti(lasciata: Lasciata) = _lasciate.update { prima ->
        (prima.filter { it.contenuto != lasciata.contenuto } + lasciata).sortedByDescending { it.quando }.take(QUANTE)
    }

    private companion object {
        /** Più di quante se ne lascino in mesi: serve solo a non far crescere il file per sempre. */
        const val QUANTE = 300
    }
}

/**
 * La bozza com'era quando Android ha chiuso l'app, salvata a ogni lettera: una frase a metà non si perde. Si rilegge prima
 * che arrivi una richiesta nuova, che così ci si aggiunge.
 */
fun bozzaRicordata(contesto: Context, ambito: CoroutineScope): Bozza {
    val file = contesto.getSharedPreferences("bozza", Context.MODE_PRIVATE)
    val testo = file.getString("testo", null).orEmpty()
    // Allegati che non si leggono più non devono portarsi via la frase, né fermare l'app a ogni avvio.
    val allegati = runCatching { allegatiDaTesto(file.getString("allegati", null) ?: "[]") }.getOrDefault(emptyList())
    val lasciate = runCatching { lasciateDaTesto(file.getString("lasciate", null) ?: "[]") }.getOrDefault(emptyList())
    val bozza = Bozza(Bozza.Contenuto(testo, allegati), lasciate)
    val letta = bozza.contenuto.value to bozza.lasciate.value
    ambito.launch {
        // Riscrivere ciò che si è appena letto può solo passare sopra a una lettera scritta nel frattempo.
        combine(bozza.contenuto, bozza.lasciate, ::Pair).dropWhile { it == letta }.collect { (adesso, messeDaParte) ->
            file.edit {
                putString("testo", adesso.testo)
                putString("allegati", allegatiInTesto(adesso.allegati))
                putString("lasciate", lasciateInTesto(messeDaParte))
            }
        }
    }
    return bozza
}
