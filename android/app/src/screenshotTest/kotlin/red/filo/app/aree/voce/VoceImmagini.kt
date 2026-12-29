package red.filo.app.aree.voce

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.Foglio
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.MenuLungo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.finti.MicrofonoFinto

private const val CORTA = "Timer 10 minuti"
private const val QUATTRO_RIGHE = "Confronta il bilocale di via Zamboni a 650 euro con quello di via Irnerio a 720, spese comprese, e dimmi quale conviene con l'abbonamento del bus"

/** Una sotto l'altra, col margine che hanno nella casa: il posto a destra non deve cambiare. */
@Composable
private fun Barre(vararg barre: Triple<Ascolto, Float, String>) = Foglio {
    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        barre.forEach { (stato, forte, scritto) -> Barra(remember { Bozza().apply { scrivi(scritto) } }, {}, microfono = remember { MicrofonoFinto(stato, forte) }) }
    }
}

@PreviewTest
@Aspetti
@Composable
fun BarraARiposo() = Barre(
    Triple(Ascolto.Riposo, 0f, ""), Triple(Ascolto.Riposo, 0f, CORTA), Triple(Ascolto.Assente, 0f, ""),
)

@PreviewTest
@Aspetti
@Composable
fun BarraInAscolto() = Barre(
    Triple(Ascolto.InAscolto(false), 0f, ""), Triple(Ascolto.InAscolto(true), .1f, ""), Triple(Ascolto.InAscolto(true, "Confronta il bilocale di via Zamboni"), 1f, ""),
    Triple(Ascolto.Trascrive("Confronta il bilocale di via Zamboni"), 0f, ""),
)

@PreviewTest
@Aspetti
@Composable
fun BarraInAttesa() = Barre(Triple(Ascolto.InAttesa(CORTA), .9f, ""), Triple(Ascolto.InAttesa(QUATTRO_RIGHE), .35f, ""))

@PreviewTest
@Aspetti
@Composable
fun BarraInAscoltoSuUnaCosa() = Foglio {
    Barra(remember { Bozza().apply { allega(Allegato.Testo("Assemblea giovedì 14 alle 18")) } }, {}, Modifier.padding(12.dp), microfono = remember { MicrofonoFinto(Ascolto.InAscolto(true), .6f) })
}

@PreviewTest
@Aspetti
@Composable
fun NelFilo() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Nota("Frase a voce di 12 secondi"), sotto = SottoIlMessaggio("trascrivo appena c'è rete") {})
        MessaggioDelFilo(CosaNelFilo.Domanda("Che differenza c'è fra i due contratti?"))
        MessaggioDelFilo(CosaNelFilo.Risposta("Il **primo** costa meno, il secondo si disdice prima.", finita = true), sotto = SottoIlMessaggio(risposte = listOf(VoceDiMenu("Ascolta") {})))
    }
}

@PreviewTest
@Aspetti
@Composable
fun MenuDelMicrofono() = Foglio {
    val voci = listOf("✓ Parte da sola", "Resta da correggere", "Quando mi fermo, aspetta · 2 secondi", "Prima di partire, aspetta · 2 secondi").map { VoceDiMenu(it) {} }
    MenuLungo(Menu("Parla a Filo", "Trascrive DeepInfra, PrimeIntellect o Groq, e l'audio si cancella subito dopo.", voci), {}, {}, Modifier.padding(16.dp))
}

@PreviewTest
@Aspetti
@Composable
fun NellaPaginaDiFilo() = Foglio {
    Column {
        RigaDiTesto("Chiave", valore = "…0001") {}
        RigaDiTesto("Chiave della voce, facoltativa", valore = "Incolla") {}
        RigaDiTesto("Chiave della voce, facoltativa", valore = "…0001 · 0,0153 $") {}
        RigaDiTesto("Microfono", valore = "Parte da sola") {}
    }
}

@PreviewTest
@Aspetti
@Composable
fun LeScelte() = Foglio { Column { SceltaDelMicrofono(sola = true, silenzio = 2, attesa = 2, {}, {}) } }

@PreviewTest
@Aspetti
@Composable
fun ISecondi() = Foglio { SceltaDeiSecondi(0..10, 2, "") {} }

/** Ogni frase che il microfono dice sopra la barra, sulle righe che le dà la casa. */
@PreviewTest
@Aspetti
@Composable
fun LaRigaDellaVoce() = Foglio {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        listOf(
            "Ascolto solo quando tocchi. L'audio va a DeepInfra, PrimeIntellect o Groq e poi si cancella", "Per parlarmi serve il microfono · Consenti", "Non ho sentito parole · Riprova",
            "La chiave della voce non va · Cambia", "Finiti i crediti della voce · Ricarica", "Non ho mandato l'audio: lo avrebbe trascritto un servizio che Filo esclude", "Un'altra app sta usando il microfono · Riprova",
        ).forEach { RigaDiTesto(it, righe = 8) {} }
    }
}
