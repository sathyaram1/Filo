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

    /** Aprire quella che si ha già davanti non la impila due volte. */
    fun apri(schermata: String, argomento: String? = null) = _pila.update { pila ->
        val posto = Posto(schermata, argomento)
        if (posto == BASE) listOf(BASE) else if (pila.last() == posto) pila else pila + posto
    }

    fun indietro() = _pila.update { if (it.size > 1) it.dropLast(1) else it }

    /** Il tasto casa, o lo schermo che si spegne. */
    fun allaBase() = _pila.update { listOf(BASE) }

    /** Per ritrovare ciò che era aperto quando Android ha chiuso l'app: un nome e un argomento per ogni posto. */
    fun inTesto(): ArrayList<String?> = _pila.value.flatMapTo(ArrayList()) { listOf(it.schermata, it.argomento) }

    /** Se nel frattempo qualcosa è già aperto vince quello: arriva da una richiesta di adesso. */
    fun rimettiDaTesto(testo: List<String?>) {
        val pila = testo.chunked(2) { Posto(it[0] ?: CASA, it.getOrNull(1)) }
        if (pila.firstOrNull() == BASE) _pila.compareAndSet(listOf(BASE), pila)
    }

    companion object {
        const val CASA = "casa"
        private val BASE = Posto(CASA)
    }
}
