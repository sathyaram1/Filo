package red.filo.app.finti

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.IconaColNome
import red.filo.app.comune.contratti.Risultati

/** Una casa con barra e risultati, per provare chi li porta dentro la finestra vera. Ha anche le schermate che si aprono da lì. */
object CasaFinta : Area {
    override val nome = "casa_finta"

    override fun schermate(servizi: Servizi) = listOf(
        Schermata(Navigazione.CASA) { CasaFinta(servizi.aree.risultati!!, servizi.bozza) },
        Schermata(Navigazione.TUTTE_LE_APP) { BasicText("Elenco delle app") },
        Schermata(Navigazione.FILO) { BasicText("Il filo, all'evento $it") },
    )
}

/** Come si mettono insieme: aperti, i risultati prendono il posto delle quattro app. */
@Composable
fun CasaFinta(risultati: Risultati, bozza: Bozza) = Column(Modifier.fillMaxSize().padding(8.dp), Arrangement.spacedBy(8.dp)) {
    val aperti by risultati.aperti.collectAsState()
    Box(Modifier.weight(1f).fillMaxWidth(), Alignment.BottomStart) {
        if (aperti) {
            risultati.Righe(Modifier)
        } else {
            Row { listOf("Bussola", "Mappe finte", "Calcolatrice", "Posta").forEach { IconaColNome(it, null, Modifier.weight(1f)) {} } }
        }
    }
    Barra(bozza, risultati::invio, alFuoco = risultati::fuoco)
}
