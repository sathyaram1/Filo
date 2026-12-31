package red.filo.app.aree.condividere

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import red.filo.app.AspettiInteri
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.ServiziFinti

@Composable
private fun Aperto(allegato: Allegato, stato: StatoArgomento? = null) {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto, listOf(Condividere)).apply { bozza.allega(allegato); bozza.segna(allegato.chi, stato) } }
    AmbienteFilo(servizi.bozza, servizi.argomenti) { SchermataArgomento(servizi, inNavigazione(allegato)) }
}

/** Un PDF che non ci sta intero: in cima si sceglie quale parte leggere. */
@PreviewTest
@AspettiInteri
@Composable
fun PdfTroppoLungo() = Aperto(
    Allegato.File("file:///1", "Codice civile.pdf", PDF, 12_400_000, 900, 1, 200),
    StatoArgomento("Ne leggo 200 per volta. Da 1 a 200", StatoArgomento.Tipo.NOTA),
)

@PreviewTest
@AspettiInteri
@Composable
fun TestoIntero() = Aperto(Allegato.Testo("Gentile cliente,\n\n" + "la informiamo che il canone cambia dal mese prossimo. ".repeat(12) + "\n\nCordiali saluti"))
