package red.filo.app.comune.componenti

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento

/** Cosa Filo ha capito da una voce del menu, sotto la riga da cui è partita: è la stessa riga del filo, col suo «Annulla». */
@Composable
fun RispostaAllaCorrezione(servizi: Servizi, evento: Evento) {
    val ambito = rememberCoroutineScope()
    var cosa by remember(evento.id) { mutableStateOf(evento.cosa) }
    MessaggioDelFilo(cosa, siAnnulla = (cosa as? CosaNelFilo.Azione)?.annullata == false, alAnnulla = {
        ambito.launch {
            servizi.filo.annulla(evento.id)
            servizi.filo.leggi(evento.id)?.let { cosa = it.cosa }
        }
    })
}
