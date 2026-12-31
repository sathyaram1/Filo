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
        // Il suo giorno è quello di chi gli stava accanto: a filo vuoto non si sa, e non si scrive.
        if (vicina == null) return listOf(Voce(mancante, 0, null))
        if ((prima >= 0 || tratto.dallInizio) && (prima < tutte.lastIndex || tratto.finoAllaFine)) tutte.add(prima + 1, Voce(mancante, vicina.quando, null))
    }

    // Una domanda tolta conta ancora: senza, ciò che ha fatto fare passerebbe a quella di prima.
    val domande = domande(tutte.flatMap { it.tolta?.eventi ?: listOfNotNull(it.evento) })
    return tutte.mapIndexed { i, voce ->
        val prima = tutte.getOrNull(i - 1)
        // Di ciò che sta sopra il pezzo letto non si sa il giorno: la data arriva quando si sa.
        val nuovo = if (prima == null) tratto.dallInizio else giorno(prima.quando) != giorno(voce.quando)
        val azione = voce.evento?.cosa as? CosaNelFilo.Azione
        val chiesto = azione?.let { domande[voce.id] }?.takeIf { (azione.domanda != null || voce.quando - it.quando < APPENA) && tolte[it.id]?.rimessa != false }
            ?.let { (it.cosa as CosaNelFilo.Domanda).testo.trim() }?.ifEmpty { null }
        if (nuovo || chiesto != null) voce.copy(nuovoGiorno = nuovo, chiesto = chiesto) else voce
    }
}

/**
 * Di quale domanda sono risposte e azioni, per il loro id. Chi non lo dice da sé è della domanda di prima, ma solo se era
 * l'unica in attesa: di due mandate insieme non si sa chi ha risposto a chi, e un'attribuzione sbagliata si porterebbe via
 * la risposta di un'altra.
 */
internal fun domande(eventi: List<Evento>): Map<Long, Evento> {
    val tutte = eventi.filter { it.cosa is CosaNelFilo.Domanda }.associateBy { it.id }
    val di = HashMap<Long, Evento>()
    var ultima: Evento? = null
    var inAttesa = 0
    var confuse = false
    var prima: Evento? = null
    for (evento in eventi) {
        val cosa = evento.cosa
        val sua = when (cosa) { is CosaNelFilo.Risposta -> cosa.domanda; is CosaNelFilo.Azione -> cosa.domanda; else -> null }
        when {
            cosa is CosaNelFilo.Domanda -> {
                // Una che non ha mai avuto risposta non confonde le altre per sempre: dopo una pausa si ricomincia.
                if (prima != null && prima.cosa !is CosaNelFilo.Domanda && evento.quando - prima.quando > APPENA) inAttesa = 0
                confuse = inAttesa > 0
                inAttesa++
                ultima = evento
            }
            sua != null -> { tutte[sua]?.let { di[evento.id] = it }; if (inAttesa > 0) inAttesa-- }
            cosa is CosaNelFilo.Risposta || cosa is CosaNelFilo.Azione -> {
                if (!confuse) ultima?.let { di[evento.id] = it }
                if (inAttesa > 0) inAttesa--
            }
        }
        prima = evento
    }
    return di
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

/** Oltre questa pausa un'azione non è più della domanda di prima, e una domanda comincia un discorso nuovo. */
private const val APPENA = 10 * 60_000L
