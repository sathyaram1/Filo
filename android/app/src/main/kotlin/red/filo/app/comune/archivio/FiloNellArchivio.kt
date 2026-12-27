package red.filo.app.comune.archivio

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Filo
import red.filo.app.comune.contratti.Tratto
import red.filo.app.comune.paroleDi

/** Il filo vero, nella tabella degli eventi. [azioni]: chi sa disfare, cercato per nome quando serve. */
class FiloNellArchivio(
    private val tabella: TabellaEventi,
    private val azioni: () -> List<Azione>,
    private val adesso: () -> Long = System::currentTimeMillis,
) : Filo {
    private val unoAllaVolta = Mutex()

    override fun flusso(quanti: Int): Flow<List<Evento>> = tabella.ultimi(quanti).map { righe -> righe.map { it.evento() } }

    override fun intorno(id: Long?, prima: Int, dopo: Int): Flow<Tratto> = if (id == null) {
        tabella.ultimi(prima).map { righe -> Tratto(righe.map { it.evento() }, dallInizio = righe.size < prima, finoAllaFine = true) }
    } else flow {
        val posto = tabella.leggiOPrima(id)
        val quando = posto?.quando ?: Long.MIN_VALUE
        emitAll(
            tabella.intorno(quando, id, prima, dopo).map { righe ->
                val fino = righe.count { it.quando < quando || it.quando == quando && it.id <= id }
                Tratto(righe.map { it.evento() }, dallInizio = fino < prima, finoAllaFine = righe.size - fino < dopo)
            },
        )
    }

    override suspend fun cerca(frase: String, quanti: Int): List<Evento> {
        // Solo lettere e cifre minuscole: nessun segno della frase arriva all'indice come un comando.
        val parole = paroleDi(frase).ifEmpty { return emptyList() }
        return tabella.cerca(parole.joinToString(" ") { "$it*" }, quanti).map { it.evento() }
    }

    override suspend fun aggiungi(cosa: CosaNelFilo): Evento {
        val quando = adesso()
        return Evento(tabella.aggiungi(cosa.riga(0, quando)), quando, cosa)
    }

    override suspend fun leggi(id: Long): Evento? = tabella.leggi(id)?.evento()

    override suspend fun aggiorna(id: Long, cosa: CosaNelFilo): Boolean =
        cosa.scritta().let { tabella.aggiorna(id, it.tipo, it.testo, it.dati) > 0 }

    override suspend fun togli(id: Long) = tabella.togli(id)

    override suspend fun rimetti(evento: Evento) {
        if (tabella.leggi(evento.id) == null) tabella.aggiungi(evento.cosa.riga(evento.id, evento.quando))
    }

    override suspend fun conArgomento(chi: String): List<Evento> = tabella.domandeCon(comeSta(chi)).map { it.evento() }.filter { it.haArgomento(chi) }

    override suspend fun annulla(id: Long): EsitoAnnulla = unoAllaVolta.withLock {
        annulla(tabella.leggi(id)?.evento()?.cosa, azioni()) { aggiorna(id, it) }
    }

    private fun CosaNelFilo.riga(id: Long, quando: Long) = scritta().let { RigaEvento(id, quando, it.tipo, it.testo, it.dati) }
    private fun RigaEvento.evento() = Evento(id, quando, CosaScritta(tipo, testo, dati).letta())
}

internal fun Evento.haArgomento(chi: String) = (cosa as? CosaNelFilo.Domanda)?.allegati?.any { it.chi == chi } == true

/** La regola di «Annulla»,la stessa per il filo vero e per quello finto. */
suspend fun annulla(cosa: CosaNelFilo?, azioni: List<Azione>, scrivi: suspend (CosaNelFilo.Azione) -> Unit): EsitoAnnulla {
    val fatta = cosa as? CosaNelFilo.Azione
    val disfa = fatta?.disfa?.takeUnless { fatta.annullata } ?: return EsitoAnnulla.NIENTE_DA_ANNULLARE
    // Un'azione che si rompe disfacendo non è disfatta, e chi ha toccato «Annulla» deve saperlo invece di vedere Filo chiudersi.
    val disfatta = try {
        azioni.find { it.nome == disfa.azione }?.annulla(disfa.ricevuta) == true
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        false
    }
    if (!disfatta) return EsitoAnnulla.NON_RIUSCITA
    scrivi(fatta.copy(annullata = true))
    return EsitoAnnulla.ANNULLATA
}
