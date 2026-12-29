package red.filo.app.aree.aggiornamenti

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.android.tools.screenshot.PreviewTest
import java.io.File
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.IconaColNome
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.comandoNudo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

private val Nuova = Scheda(5, "0.0.5", "", 48_200_000, "", 26, "La riga sopra le quattro app non si sposta più mentre la leggi")

/** Come la casa: la riga sopra le quattro app. */
@Composable
private fun NellaCasa(riga: String, menu: Menu? = null) {
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        val ambiente = LocalAmbiente.current
        remember { menu?.let { ambiente.apri(it, Rect(0f, 1500f, 1000f, 1650f)) } }
        Column(Modifier.fillMaxSize().padding(16.dp), Arrangement.spacedBy(8.dp, Alignment.Bottom)) {
            RigaDiTesto(riga, righe = 8) {}
            Row(Modifier.fillMaxWidth()) { listOf("Telefono", "Messaggi", "Fotocamera", "Browser").forEach { IconaColNome(it, null, Modifier.weight(1f)) {} } }
            Barra(bozza, {})
        }
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun FiloNuovoPronto() = NellaCasa("Filo nuovo pronto · Installa")

@Composable
private fun ColMenu(novita: String) =
    NellaCasa("Filo nuovo pronto · Installa", Menu("Filo nuovo pronto · Installa", percheInstallare(Nuova.copy(novita = novita)), listOf(VoceDiMenu("Installa") {}, VoceDiMenu("Non dirmelo più") {})))

@PreviewTest
@AspettiInteri
@Composable
fun MenuConLeNovita() = ColMenu(Nuova.novita)

@PreviewTest
@AspettiInteri
@Composable
fun MenuConNovitaLunghe() = ColMenu(List(14) { "La ricerca trova anche le persone col nome scritto male, e le mette prima delle app che usi poco" }.joinToString(". "))

@PreviewTest
@AspettiInteri
@Composable
fun IlMotivoDelPermesso() = NellaCasa("$PERCHE_IL_PERMESSO · Apri")

@PreviewTest
@Aspetti
@Composable
fun LePagineDiFilo() = Foglio {
    Column {
        RigaDiTesto("Versione", valore = "Filo 0.0.4") {}
        val passi = listOf(
            Passo.Fermo to null, Passo.Controllo to null, Passo.Ultima to null, Passo.Scarico(43) to null, Passo.Fermo to Nuova, Passo.Preparo to Nuova, Passo.SuiDatiMobili(Nuova) to null,
            Passo.Fallito(Motore.NON_RIESCO) to null, Passo.Fallito("Filo 0.0.5 non ci sta: servono 147 MB, ne hai 40") to null,
            Passo.Fallito("Filo 0.0.5 non si è installato: non c'è abbastanza spazio", installando = true) to Nuova,
        )
        passi.forEach { (passo, pronta) -> RigaDiTesto("Controlla adesso", valore = fraseDi(passo, pronta)) {} }
        RigaDiTesto("Aggiornamenti automatici", valore = "Acceso") {}
    }
}

@PreviewTest
@Aspetti
@Composable
fun NelFilo() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Nota("Ora hai Filo 0.0.5. ${Nuova.novita}"))
        MessaggioDelFilo(CosaNelFilo.Gruppo("Ora hai Filo 0.0.5: cosa cambia", 1, listOf(Nuova.novita)))
        MessaggioDelFilo(CosaNelFilo.Nota("Ho scaricato Filo 0.0.5 ma il file non era quello giusto. L'ho buttato, non è stato installato niente."))
        MessaggioDelFilo(CosaNelFilo.Nota("Filo 0.0.5 non si è installato: non c'è abbastanza spazio. Resta il Filo che avevi, coi tuoi dati."))
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun VersioneCorrettaNellaRiserva() = AndroidView({ it.comandoNudo(fraseDiRiserva(Passo.Fermo, Nuova, siPuoInstallare = false)) {} }, Modifier.fillMaxWidth())

@PreviewTest
@AspettiInteri
@Composable
fun PassiPerTornareIndietro() =AndroidView({ PassiPerTornare(it, Motore.Prima(4, "0.0.4", "", File("nessuno")), { null }, { true }) {} }, Modifier.fillMaxSize())
