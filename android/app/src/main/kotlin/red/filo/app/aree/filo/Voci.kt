package red.filo.app.aree.filo

import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Tratto

/** Una riga della schermata: un evento, o ciò che ne resta quando è stato tolto. */
internal data class Voce(
    val id: Long,
    val quando: Long,
    val evento: Evento?,
    val tolta: Tolta? = null,
    /** È la prima del suo giorno: sopra va la data. */
    val nuovoGiorno: Boolean = false,
    /** Ciò che l'utente aveva appena chiesto, per un'azione. */
    val chiesto: String? = null,
)

/** [mancante]: l'evento a cui portava una notifica, se intanto è stato tolto: al suo posto lo si dice. */
internal fun voci(tratto: Tratto, tolte: Map<Long, Tolta>, mancante: Long? = null): List<Voce> {
    val eventi = tratto.eventi
    val diTolte = tolte.values.flatMapTo(HashSet()) { t -> t.eventi.map { it.id } }
    val inOrdine = compareBy<Voce>({ it.quando }, { it.id })
    fun dentro(voce: Voce) = (tratto.dallInizio || eventi.isNotEmpty() && inOrdine.compare(voce, eventi.first().voce()) > 0) &&
        (tratto.finoAllaFine || eventi.isNotEmpty() && inOrdine.compare(voce, eventi.last().voce()) < 0)

    val tenute = tolte.flatMap { (chi, tolta) ->
        if (tolta.rimessa) tolta.eventi.map { it.voce() } else listOf(Voce(chi, tolta.eventi.first().quando, null, tolta))
    }.filter(::dentro)
    val tutte = (eventi.filter { it.id !in diTolte }.map { it.voce() } + tenute).sortedWith(inOrdine).toMutableList()
    if (mancante != null && tutte.none { it.id == mancante }) {
        val prima = tutte.indexOfLast { it.id < mancante }
        val vicina = tutte.getOrNull(maxOf(prima, 0))
        if ((prima >= 0 || tratto.dallInizio) && (prima < tutte.lastIndex || tratto.finoAllaFine)) tutte.add(prima + 1, Voce(mancante, vicina?.quando ?: 0, null))
    }

    var domanda: Evento? = null
    return tutte.mapIndexed { i, voce ->
        val prima = tutte.getOrNull(i - 1)
        // Di ciò che sta sopra il pezzo letto non si sa il giorno: la data arriva quando si sa.
        val nuovo = if (prima == null) tratto.dallInizio else giorno(prima.quando) != giorno(voce.quando)
        val cosa = voce.evento?.cosa
        if (cosa is CosaNelFilo.Domanda) domanda = voce.evento
        val chiesto = domanda?.takeIf { cosa is CosaNelFilo.Azione && voce.quando - it.quando < APPENA }?.let { (it.cosa as CosaNelFilo.Domanda).testo.trim() }?.ifEmpty { null }
        if (nuovo || chiesto != null) voce.copy(nuovoGiorno = nuovo, chiesto = chiesto) else voce
    }
}

private fun Evento.voce() = Voce(id, quando, this)

/** Ciò che è rimasto uguale resta lo stesso oggetto: si ridisegna solo la risposta che cresce. */
internal fun Tratto.riusando(prima: Tratto?): Tratto {
    val vecchi = prima?.eventi?.associateBy { it.id } ?: return this
    return copy(eventi = eventi.map { nuovo -> vecchi[nuovo.id]?.takeIf { it == nuovo } ?: nuovo })
}

/** Dove si apre il filo: sull'ultima cosa, o sulla domanda se l'ultima è la sua risposta. Lunga, si legge dall'inizio. */
internal fun puntoDiAdesso(eventi: List<Evento>): Long? {
    val ultimo = eventi.lastOrNull() ?: return null
    val prima = eventi.getOrNull(eventi.size - 2)
    return if (ultimo.cosa is CosaNelFilo.Risposta && prima?.cosa is CosaNelFilo.Domanda) prima.id else ultimo.id
}

/** Un'azione più lontana di così dalla domanda di prima non è la sua. */
private const val APPENA = 10 * 60_000L
