package red.filo.app.aree.filo

import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.FonteDiRicerca

/** Come si vede il filo davanti alla casa (6.6), e come si cerca. Chi ci scrive passa da `servizi.filo`. */
object IlFilo : Area {
    override val nome = "filo"

    override fun schermate(servizi: Servizi): List<Schermata> {
        val stato = StatoDelFilo(servizi)
        return listOf(Schermata(Navigazione.FILO, sopraLaCasa = true) { SchermataDelFilo(servizi, stato, it?.toLongOrNull()) })
    }

    override fun fonti(servizi: Servizi): List<FonteDiRicerca> =listOf(FonteDelFilo(servizi.filo))
}
