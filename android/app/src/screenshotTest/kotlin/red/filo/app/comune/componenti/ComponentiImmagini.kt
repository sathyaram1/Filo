package red.filo.app.comune.componenti

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/** L'icona di un'app inventata: tonda e piena, come quasi tutte. */
private class IconaFinta(private val colore: Color) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() = drawCircle(colore)
}

private val App = listOf("Bussola" to Color(0xFF3B7DD8), "Mappe finte" to Color(0xFF2E9E5B), "Calcolatrice scientifica" to Color(0xFFB8503C), "Posta" to null)

private val MenuDiProva = Menu(
    "Calcolatrice scientifica",
    "Sta qui perché la apri quasi ogni giorno a quest'ora",
    listOf("Tienila qui", "Non metterla qui", "Informazioni", "Disinstalla").map { VoceDiMenu(it) {} },
    CosaTrascinabile("Calcolatrice scientifica", Allegato.Testo("Calcolatrice scientifica")),
)

@Composable
private fun QuattroApp() = Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp)) {
    App.forEach { (nome, colore) -> IconaColNome(nome, colore?.let(::IconaFinta), Modifier.weight(1f)) {} }
}

@Composable
private fun Righe() = Column {
    RigaDiTesto("Persona Inventata", sotto = "Scritta ieri", icona = IconaFinta(Color(0xFF7A5BB0)), accesa = true) {}
    RigaDiTesto("Bussola", icona = IconaFinta(Color(0xFF3B7DD8))) {}
    RigaDiTesto("Tetto di spesa del mese", valore = "4,20 $ su 20 $") {}
    RigaDiTesto("Speso", valore = "4,20 $ su 20 $, fino al 31 dicembre") {}
    RigaDiTesto("Una riga così lunga che non ci sta in una riga sola e nemmeno in due, perché chi l'ha scritta non si è fermato in tempo", sotto = "Anche quella sotto, quando è lunga, si vede tagliata") {}
}

@Composable
private fun Messaggi() = Column {
    MessaggioDelFilo(CosaNelFilo.Domanda("Quanto devo in tutto?", listOf(Allegato.File("content://1", "conto-di-prova.pdf", "application/pdf"))), stato = "parte appena c'è rete")
    MessaggioDelFilo(CosaNelFilo.Risposta("Sono 42 euro, da pagare entro venerdì", finita = false))
    MessaggioDelFilo(CosaNelFilo.Risposta("", finita = true, errore = ErroreModello.CREDITI))
    MessaggioDelFilo(CosaNelFilo.Azione("Sveglia messa alle 7:30", Disfa("sveglia", "1")))
    MessaggioDelFilo(CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina"), annullata = true))
    MessaggioDelFilo(CosaNelFilo.Gruppo("64 notifiche, fra cui Posta e Meteo", 64, listOf("Posta", "Meteo")))
    MessaggioDelFilo(CosaNelFilo.Nota("Ho tolto il suono a Calcetto"))
}

@Composable
private fun Formattata() = MessaggioDelFilo(
    CosaNelFilo.Risposta(
        "## Il conto\nSono **42 euro**, da pagare entro *venerdì*:\n- 30 di {{quota fissa|La parte che si paga anche senza consumare}}\n- 12 di consumi\n" +
            "I dettagli sono [nella pagina del gestore](https://esempio.it), il codice è `AB-12`.",
        finita = true,
    ),
)

/** I cinque tipi di oggetto insieme, disposti come la casa. */
@PreviewTest
@AspettiInteri
@Composable
fun PaginaDiProva() {
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        val ambiente = LocalAmbiente.current
        // Durante la composizione e non in un effetto: chi disegna l'immagine non ne fa una seconda.
        remember { ambiente.apri(MenuDiProva, Rect(560f, 1800f, 800f, 2000f)) }
        Column(Modifier.fillMaxSize().padding(16.dp), Arrangement.spacedBy(8.dp)) {
            // Il filo scorre: coi caratteri doppi è più alto dello schermo, e la barra resta intera.
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) { Messaggi() }
            RigaDiTesto("3 per te · 87 da parte") {}
            QuattroApp()
            Barra(bozza, {})
        }
    }
}

@PreviewTest
@Aspetti
@Composable
fun Icone() = Foglio { QuattroApp() }

@PreviewTest
@Aspetti
@Composable
fun RigheDiTesto() = Foglio { Righe() }

@PreviewTest
@Aspetti
@Composable
fun MessaggiDelFilo() = Foglio { Messaggi() }

@PreviewTest
@Aspetti
@Composable
fun RispostaFormattata() = Foglio { Formattata() }

@PreviewTest
@Aspetti
@Composable
fun MenuDellaPressioneLunga() = Foglio { MenuLungo(MenuDiProva, {}, {}, Modifier.padding(16.dp)) }

@PreviewTest
@Aspetti
@Composable
fun BarraVuotaPienaEConAllegati() {
    val scritta = remember { Bozza().apply { scrivi("Che ore sono a Tokyo adesso, e a che ora posso chiamare senza svegliare nessuno?") } }
    val conAllegati = remember {
        Bozza().apply {
            allega(Allegato.File("content://1", "contratto-di-affitto-con-un-nome-molto-lungo.pdf", "application/pdf"))
            allega(Allegato.Link("https://esempio.it", "Una pagina"))
        }
    }
    Foglio {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(16.dp)) { listOf(Bozza(), scritta, conAllegati).forEach { Barra(it, {}) } }
    }
}
