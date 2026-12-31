package red.filo.app.comune

import kotlinx.coroutines.flow.first
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Companion.RIFIUTI
import red.filo.app.comune.archivio.RigaScelta.Dove.RIGA
import red.filo.app.comune.archivio.RigaScelta.Gesto.RIFIUTATA
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.RIMETTI

// I no alle proposte della riga. Due dello stesso tipo, senza un sì in mezzo, lo spengono finché non si tocca «Rimetti».

/** L'azione dietro «Rimetti»: sta scritta nel filo, e il nome non si cambia. */
const val PROPOSTE_SPENTE = "proposte_spente"

fun List<RigaScelta>.spento(tipo: String) = count { it.scelta == RIFIUTATA && it.tipo == tipo } >= RIFIUTI

/** [frase]: cosa dice il filo se con questo no il tipo si spegne. */
suspend fun Servizi.rifiuta(tipo: String, chiave: String, volte: Int, quando: Long, frase: String) {
    val scelte = archivio.scelte()
    if (scelte.di(RIGA).first().spento(tipo)) return
    repeat(volte) { scelte.aggiungi(RigaScelta(quando = quando, dove = RIGA, scelta = RIFIUTATA, cosa = chiave, tipo = tipo)) }
    if (scelte.di(RIGA).first().spento(tipo)) filo.aggiungi(CosaNelFilo.Azione(frase, Disfa(PROPOSTE_SPENTE, tipo, RIMETTI)))
}
