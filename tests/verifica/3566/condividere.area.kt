package red.filo.app.aree.condividere

import red.filo.app.comune.Area
import red.filo.app.comune.Componente
import red.filo.app.comune.Servizi

/** L'area di «Condividi» quando sa fare la sua parte: accende i suoi due componenti, come dicono le istruzioni. */
object Condividere : Area {
    override val nome = "condividere"
    override fun avvia(servizi: Servizi) {
        servizi.componenti.accendi(Componente.CONDIVIDI)
        servizi.componenti.accendi(Componente.TESTO_SELEZIONATO)
    }
}
