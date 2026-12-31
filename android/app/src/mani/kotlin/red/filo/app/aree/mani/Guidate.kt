package red.filo.app.aree.mani

import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.AppGuidate
import red.filo.app.comune.contratti.AppInMano

/** Il [Motore] visto da chi guida un compito: tutto ciò che si può chiedere passa dalle sue difese. */
internal class Guidate(private val servizi: Servizi, private val motore: StateFlow<Motore?>, private val portiere: Portiere) : AppGuidate {
    override val titolo = INTERRUTTORE
    override val accese = combine(Accesso.come, motore) { come, m -> come == Accesso.Come.ACCESO && m != null }
        .stateIn(servizi.ambito, SharingStarted.Eagerly, false)

    override fun apriLaPagina() { servizi.navigazione.apri(SCHERMATA_MANI) }
    override fun nome(pacchetto: String) = portiere.nome(pacchetto)
    override fun perNo(pacchetto: String) = if (portiere.giudizio(pacchetto).scelta == Scelta.MAI) portiere.perche(pacchetto) else null

    override suspend fun <T : Any> guida(nome: String, nominata: (String) -> Boolean, mostra: () -> Unit, guida: suspend AppInMano.() -> T): T? {
        val m = motore.value ?: return null
        m.libera()
        return m.compito(nome, Guidato(nominata, mostra), guida)
    }
}
