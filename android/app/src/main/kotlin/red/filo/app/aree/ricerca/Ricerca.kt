package red.filo.app.aree.ricerca

import kotlinx.coroutines.flow.first
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta

/** La ricerca mentre si scrive: porta le righe sopra la barra e le fonti del telefono. Cerca solo qui dentro, senza rete. */
object Ricerca : Area {
    override val nome = "ricerca"

    override fun fonti(servizi: Servizi) = AppDelTelefono(servizi.contesto).let { telefono ->
        listOf(
            FonteApp(telefono),
            FonteScorciatoie(telefono),
            FonteChat(telefono, { servizi.archivio.notifiche() }),
            FontePersone(servizi.contesto, servizi.permessi) { Abitudini.ultimiModi(servizi.archivio.scelte().di(RigaScelta.Dove.RICERCA).first()) },
            FonteImpostazioni(servizi.contesto),
            FonteFilo({ servizi.filo }),
        )
    }

    override fun risultati(servizi: Servizi) = Cercatore(servizi)
    override fun azioni(servizi: Servizi) = listOf(Nascondi { cercatore(servizi) }, NonProporrePersone { cercatore(servizi) })
    override fun avvia(servizi: Servizi) = cercatore(servizi).avvia()

    private fun cercatore(servizi: Servizi) = servizi.aree.risultati as Cercatore
}
