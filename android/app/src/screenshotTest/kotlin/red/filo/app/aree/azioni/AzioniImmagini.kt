package red.filo.app.aree.azioni

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.Foglio
import red.filo.app.comune.componenti.MenuLungo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.VoceDiMenu

private fun parole(vararg testi: String) = testi.map { Seguito(it, "finta", "{}") }

@Composable
private fun Riga(cosa: CosaNelFilo) = MessaggioDelFilo(cosa, alSeguito = {})

@PreviewTest
@Aspetti
@Composable
fun LeRigheDelleAzioni() = Foglio {
    Column {
        Riga(CosaNelFilo.Domanda("timer 20 minuti tubo"))
        Riga(CosaNelFilo.Azione("Chiesto all'orologio: timer di 20 minuti, tubo, finisce alle 10:42", seguiti = parole("Apri")))
        Riga(CosaNelFilo.Domanda("scrivi ad anna che arrivo tardi"))
        Riga(CosaNelFilo.Azione("Preparato per Anna Bruni, la persona a cui scrivi di più, su WhatsApp: «Arrivo tardi, esco adesso»", seguiti = parole("Cambia", "Apri", "Con un SMS")))
        Riga(CosaNelFilo.Domanda("torcia"))
        Riga(CosaNelFilo.Azione("Torcia accesa", Disfa("torcia", "false", "Spegni")))
        Riga(CosaNelFilo.Azione("Evento preparato: giovedì 31 dicembre, 15:00, Cliente nuovo", Disfa("prepara_evento", "x", dopo = "Se l'hai salvato, toglilo dal calendario"), annullata = true))
    }
}

@PreviewTest
@Aspetti
@Composable
fun LeRigheCheAspettano() = Foglio {
    Column {
        Riga(CosaNelFilo.Domanda("chiama anna"))
        Riga(CosaNelFilo.Azione("Quale anna?", seguiti = parole("Anna Bruni, +39 333 111 1111", "Anna Rossi del reparto di medicina, +39 333 222 2222"), daScegliere = true))
        Riga(CosaNelFilo.Azione("Per trovare anna devo vedere le persone in rubrica", seguiti = parole("Cerca anche fra le persone", "Apri il telefono"), daScegliere = true))
        MessaggioDelFilo(CosaNelFilo.Domanda("avvisami fra venti minuti"), stato = "parte appena c'è rete")
        Riga(CosaNelFilo.Azione("Timer di 20 minuti", seguiti = parole("Avvia")))
        Riga(CosaNelFilo.Azione("WhatsApp non c'è su questo telefono", seguiti = parole("Scrivi un SMS")))
    }
}
