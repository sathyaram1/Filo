package red.filo.app.comune

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import red.filo.app.comune.contratti.Allegato

/**
 * Ciò che sta nella barra adesso. È una sola per tutta l'app: una cosa condivisa da un'altra app, trascinata o scelta con
 * «Chiedi a Filo» arriva qui, dovunque sia la barra che si vede.
 */
class Bozza {
    data class Contenuto(val testo: String = "", val allegati: List<Allegato> = emptyList())

    private val _contenuto = MutableStateFlow(Contenuto())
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
