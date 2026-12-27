package red.filo.app.comune

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.contratti.Allegato

/**
 * Ciò che sta nella barra adesso. È una sola per tutta l'app: una cosa condivisa da un'altra app, trascinata o scelta con
 * «Chiedi a Filo» arriva qui, dovunque sia la barra che si vede.
 */
class Bozza(iniziale: Contenuto = Contenuto()) {
    data class Contenuto(val testo: String = "", val allegati: List<Allegato> = emptyList())

    private val _contenuto = MutableStateFlow(iniziale)
    val contenuto: StateFlow<Contenuto> = _contenuto.asStateFlow()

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
    val riletto = Bozza.Contenuto(testo, allegati)
    val bozza = Bozza(riletto)
    ambito.launch {
        // Ciò che si è appena riletto non si riscrive: in ritardo, cancellerebbe quello che nel frattempo è stato salvato.
        bozza.contenuto.dropWhile { it == riletto }.collect {
            file.edit {
                putString("testo", it.testo)
                putString("allegati", allegatiInTesto(it.allegati))
            }
        }
    }
    return bozza
}
