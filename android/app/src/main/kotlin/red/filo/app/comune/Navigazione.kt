package red.filo.app.comune

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Dove si è: la casa in fondo, e sopra le schermate aperte. Una schermata si apre per nome. */
class Navigazione {
    data class Posto(val schermata: String, val argomento: String? = null)

    private val _pila = MutableStateFlow(listOf(BASE))
    val pila: StateFlow<List<Posto>> = _pila.asStateFlow()

    private val _mosse = MutableStateFlow(0)

    /** Cresce a ogni richiesta, anche quando la pila resta uguale: il tasto casa premuto in casa deve chiudere il menu aperto. */
    val mosse: StateFlow<Int> = _mosse.asStateFlow()

    private fun muovi(come: (List<Posto>) -> List<Posto>) {
        _pila.update(come)
        _mosse.update { it + 1 }
    }

    /**
     * Aprire quella che si ha già davanti non la impila due volte. Il filo è uno solo: un altro punto prende il posto di
     * quello di prima, e «indietro» ne esce invece di ripassare per ogni ricerca.
     */
    fun apri(schermata: String, argomento: String? = null) = muovi { pila ->
        val posto = Posto(schermata, argomento)
        when {
            posto == BASE -> listOf(BASE)
            pila.last() == posto -> pila
            schermata == FILO -> pila.dropLastWhile { it.schermata == FILO } + posto
            else -> pila + posto
        }
    }

    fun indietro() = muovi { if (it.size > 1) it.dropLast(1) else it }

    /** Il tasto casa, o lo schermo che si spegne. */
    fun allaBase() = muovi { listOf(BASE) }

    /** Per ritrovare ciò che era aperto quando Android ha chiuso l'app: un nome e un argomento per ogni posto. */
    fun inTesto(): ArrayList<String?> = _pila.value.flatMapTo(ArrayList()) { listOf(it.schermata, it.argomento) }

    /** Se nel frattempo qualcosa è già aperto vince quello: arriva da una richiesta di adesso. */
    fun rimettiDaTesto(testo: List<String?>) {
        val pila = testo.chunked(2) { Posto(it[0] ?: CASA, it.getOrNull(1)) }
        if (pila.firstOrNull() == BASE) _pila.compareAndSet(listOf(BASE), pila)
    }

    companion object {
        const val CASA = "casa"

        /** I due lati della casa: li disegna lei insieme a sé, perché seguano il dito. Si aprono per nome come le altre. */
        const val TUTTE_LE_APP = "tutte_le_app"

        /** L'argomento è l'id dell'evento a cui portare e, dopo uno spazio, le parole cercate che ci si vogliono leggere. Senza, si apre su adesso. */
        const val FILO = "filo"

        /** Le impostazioni di Filo. */
        const val PAGINA_DI_FILO = "pagina_di_filo"
        val BASE = Posto(CASA)
    }
}
