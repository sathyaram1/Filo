package red.filo.app.aree.diventarecasa

import android.app.Application
import kotlinx.coroutines.launch
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/**
 * Filo al posto della casa del telefono: il ruolo, il primo avvio, la pagina di Filo e la casa di riserva (6.11, 6.12). La
 * riserva parte prima delle aree, da `FiloApp`.
 */
object DiventareCasa : Area {
    override val nome = "diventarecasa"

    override fun vociDiPagina(servizi: Servizi) = vociDiCasa(servizi)
    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOf(Avvisi(servizi))
    override fun fonti(servizi: Servizi): List<FonteDiRicerca> = listOf(PaginaFraIRisultati)
    override fun schermate(servizi: Servizi) = listOf(
        Schermata(Navigazione.PAGINA_DI_FILO) { PaginaDiFilo(servizi, it) },
        Schermata(Avvisi.CHIUSURA) { UltimaChiusura(servizi) },
    )

    override fun avvia(servizi: Servizi) {
        (servizi.contesto.applicationContext as? Application)?.let { Davanti(it, servizi.navigazione, Riserva(it)).comincia() }
        servizi.ambito.launch { Battito(servizi).batti() }
    }
}

/** «impostazioni di Filo» scritto nella barra. */
private object PaginaFraIRisultati : FonteDiRicerca {
    override val nome = "pagina_di_filo"

    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(
        nome,
        listOf(
            VoceDiRicerca(
                nome, "pagina", TipoDiVoce.IMPOSTAZIONE, "Impostazioni di Filo",
                parole = listOf("Impostazioni di Filo", "pagina di Filo", "preferenze", "torna alla casa di prima", "casa del telefono").map { Parola(it, Origine.NOME) },
                apri = Apertura.Schermata(Navigazione.PAGINA_DI_FILO),
            ),
        ),
    )
}
