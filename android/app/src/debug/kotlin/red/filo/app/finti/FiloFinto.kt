package red.filo.app.finti

import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import red.filo.app.comune.archivio.annulla
import red.filo.app.comune.archivio.haArgomento
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.Tratto
import red.filo.app.comune.contratti.testoIntero
import red.filo.app.comune.paroleDi
import red.filo.app.comune.trovate

/** Il filo in memoria. Passa le stesse prove di quello vero (FiloTest). */
class FiloFinto(
    iniziali: List<CosaNelFilo> = emptyList(),
    private val azioni: () -> List<Azione> = { emptyList() },
    private val adesso: () -> Long = { 0 },
) : Filo {
    private val unoAllaVolta = Mutex()
    private val ultimo = AtomicLong(iniziali.size.toLong())
    private val tutti = MutableStateFlow(iniziali.mapIndexed { i, cosa -> Evento(i + 1L, adesso(), cosa) })
    val eventi: List<Evento> get() = tutti.value
    val cose: List<CosaNelFilo> get() = eventi.map { it.cosa }

    override fun flusso(quanti: Int): Flow<List<Evento>> = tutti.map { it.takeLast(quanti) }

    override fun intorno(id: Long?, prima: Int, dopo: Int): Flow<Tratto> = tutti.map { lista ->
        val fino = if (id == null) lista.size else lista.indexOfLast { it.id <= id } + 1
        val da = maxOf(0, fino - prima)
        val a = if (id == null) fino else minOf(lista.size, fino + dopo)
        Tratto(lista.subList(da, a), dallInizio = fino < prima, finoAllaFine = id == null || lista.size - fino < dopo)
    }

    override suspend fun cerca(frase: String, quanti: Int): List<Evento> {
        val parole = paroleDi(frase).ifEmpty { return emptyList() }
        return eventi.filter { e -> parole.all { trovate(e.cosa.testoIntero, listOf(it)).isNotEmpty() } }
            .asReversed().sortedBy { it.cosa is CosaNelFilo.Gruppo }.take(quanti)
    }

    override suspend fun aggiungi(cosa: CosaNelFilo, quando: Long?): Evento = Evento(ultimo.incrementAndGet(), quando ?: adesso(), cosa).also(::metti)

    override suspend fun leggi(id: Long): Evento? = eventi.find { it.id == id }

    override suspend fun aggiorna(id: Long, cosa: CosaNelFilo): Boolean {
        if (eventi.none { it.id == id }) return false
        tutti.update { lista -> lista.map { if (it.id == id) it.copy(cosa = cosa) else it } }
        return true
    }

    override suspend fun togli(id: Long) = tutti.update { lista -> lista.filterNot { it.id == id } }

    override suspend fun rimetti(evento: Evento) {
        if (eventi.none { it.id == evento.id }) metti(evento)
    }

    override suspend fun conArgomento(chi: String): List<Evento> = eventi.filter { it.haArgomento(chi) }

    override suspend fun annulla(id: Long): EsitoAnnulla = unoAllaVolta.withLock {
        annulla(eventi.find { it.id == id }?.cosa, azioni()) { aggiorna(id, it) }
    }

    private fun metti(evento: Evento) = tutti.update { lista -> (lista + evento).sortedWith(compareBy({ it.quando }, { it.id })) }
}
