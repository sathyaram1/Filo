package red.filo.app.aree.casa

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/** La casa com'è quando la sua area l'ha riempita: un risultato di ricerca a metà schermo, e la barra. */
object Casa : Area {
    override val nome = "casa"
    private val menu = Menu(
        "Persona Inventata", voci = listOf("Chiama", "Scrivi", "Altri modi", "Non mostrarlo più").map { VoceDiMenu(it) {} },
        cosa = CosaTrascinabile("Persona Inventata", Allegato.Testo("Persona Inventata")),
    )

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(Navigazione.CASA) {
            Column {
                Spacer(Modifier.height(250.dp))
                RigaDiTesto("Persona di prova", menu = menu) {}
                Barra(servizi.bozza, {})
            }
        },
    )
}
