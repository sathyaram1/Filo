package red.filo.app.aree.condividere

import red.filo.app.comune.Area
import red.filo.app.comune.Componente
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Argomenti

/** Filo nel menu «Condividi» e fra le voci di un testo selezionato (6.9), e le cose allegate a una domanda da qui e da ogni altra area. */
object Condividere : Area {
    override val nome = "condividere"
    override val impostazioni = IMPOSTAZIONI_DEGLI_ARGOMENTI

    override fun argomenti(servizi: Servizi): Argomenti = ArgomentiVeri(servizi)

    internal fun argomentiDi(servizi: Servizi) = servizi.argomenti as ArgomentiVeri

    override fun schermate(servizi: Servizi) = listOf(Schermata(SCHERMATA_ARGOMENTO) { argomento -> SchermataArgomento(servizi, argomento) })

    override fun avvia(servizi: Servizi) {
        listOf(Componente.CONDIVIDI, Componente.TESTO_SELEZIONATO).forEach(servizi.componenti::accendi)
        argomentiDi(servizi).avvia()
    }
}
