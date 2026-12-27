package red.filo.app.aree.casa

import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina

/** La schermata di casa: la barra, le quattro app, la riga, tutte le app (6.1, 6.2, 6.7, 6.8). La schermata si chiama `Navigazione.CASA`. */
object Casa : Area {
    override val nome = "casa"

    private var stato: StatoDellaCasa? = null

    /** Uno per app che gira: nelle prove ne girano tante, una dopo l'altra. */
    @Synchronized
    internal fun stato(servizi: Servizi): StatoDellaCasa = stato?.takeIf { it.servizi === servizi } ?: StatoDellaCasa(servizi).also { stato = it }

    override fun avvia(servizi: Servizi) = stato(servizi).avvia()
    override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.CASA, finoAiBordi = true, sfondoDelTelefono = true) { SchermataCasa(stato(servizi)) })
    override fun proposte(servizi: Servizi) = listOf(stato(servizi).passoUso)
    override fun azioni(servizi: Servizi) = listOf(AppInCasa(servizi) { stato(servizi).quattro }, ProposteSpente(servizi))

    override fun vociDiPagina(servizi: Servizi) = listOf(
        VoceDiPagina(
            VoceDiPagina.Posto.COSA_VEDE_FILO,
            "L'app che apri era fra le quattro",
            "Filo guarda la prima app che apri dopo aver visto la casa, e conta quante volte era fra le quattro e quante lo sarebbe stata con otto. " +
                "Un'app aperta da una notifica conta anche lei. Se Filo non può vedere quali app usi conta solo quelle aperte da qui, e il numero è più alto del vero",
            // Il permesso può essere cambiato: si guarda ogni volta che la pagina si apre.
            flow { stato(servizi).uso.quanteGiuste().map { it.inBreve() }.collect(::emit) },
        ) {},
    )
}
