package red.filo.app.aree.chiedi

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.Foglio
import red.filo.app.comune.componenti.MenuLungo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.primaDiAprire
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.ModelloDelPosto
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu

@PreviewTest
@Aspetti
@Composable
fun DomandeFerme() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Domanda("come si spurga questa caldaia"), sotto = SottoIlMessaggio("parte appena c'è rete"))
        MessaggioDelFilo(CosaNelFilo.Domanda("quanto costa un raccordo da 3/4"), sotto = SottoIlMessaggio("Speso il tetto di dicembre, ${dollari(20)} · Riprova") {})
        MessaggioDelFilo(CosaNelFilo.Risposta("1. Spegni la caldaia\n2. Apri la valvola del termosifone più alto", finita = true), sotto = SottoIlMessaggio("si è interrotta, continua appena c'è rete"))
    }
}

@PreviewTest
@Aspetti
@Composable
fun LaConferma() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Domanda("me la segni?", listOf(Allegato.Testo("Assemblea giovedì 14 alle 18, rispondere subito"))))
        MessaggioDelFilo(
            CosaNelFilo.Risposta("Il messaggio parla di un'assemblea giovedì 14, ore 18. Chi l'ha scritto non lo posso sapere.", finita = true),
            sotto = SottoIlMessaggio(
                "Segno «Assemblea», giovedì 14 gennaio, ore 18?\nDove: via Inventata 3\nFilo ha letto un testo scritto da altri: controlla prima di dire sì.",
                risposte = listOf(VoceDiMenu("Sì") {}, VoceDiMenu("No") {}),
            ),
        )
    }
}

@PreviewTest
@Aspetti
@Composable
fun DovePortaUnLink() = Foglio {
    MenuLungo(primaDiAprire("https://museo-orari.ostile.esempio.it/apri?d=conto+inventato+0001+saldo+1.234,56&da=lettera+della+banca") {}, {}, {}, Modifier.padding(16.dp))
}

@PreviewTest
@Aspetti
@Composable
fun IModelliPerUnaDomanda() = Foglio {
    val voci = ModelloClaude.entries.map { m ->
        val tempo = if (m == ModelloClaude.OPUS) "2 s" else "— ${m.velocita}"
        VoceDiMenu(voceDelModello(m.nome, m.adatto, circa(m.costo(Uso(scritti = 3_000, uscita = 400))), tempo)) {}
    }
    MenuLungo(Menu("Chiedi a Filo", "Speso ${Speso(12_400_000, false, 20).suTetto} questo mese", voci), {}, {}, Modifier.padding(16.dp))
}

@PreviewTest
@Aspetti
@Composable
fun IlModelloDiSempre() = Foglio {
    SceltaDelModello(ModelloClaude.entries.map { it.riga(if (it == ModelloClaude.OPUS) "2 s" else "— ${it.velocita}", it.costo(Uso(scritti = 900_000, uscita = 250_000))) }, ModelloClaude.OPUS.name, SPIEGA_CHI_PAGA) {}
}

private val DelPosto = listOf(ModelloDelPosto("anthropic/claude-opus-5.6"), ModelloDelPosto("anthropic/claude-sonnet-5.5"), ModelloDelPosto("anthropic/claude-haiku-5.5"))
private fun tempo(m: ModelloDelPosto) = if (m == DelPosto[0]) "2 s" else "—"

@PreviewTest
@Aspetti
@Composable
fun IModelliColPosto() = Foglio {
    val voci = DelPosto.map { VoceDiMenu(voceDelModello(it.nome, ModelloClaude.di(it.id)?.adatto, it.consumo, tempo(it))) {} }
    MenuLungo(Menu("Chiedi a Filo", voci = voci), {}, {}, Modifier.padding(16.dp))
}

@PreviewTest
@Aspetti
@Composable
fun IlModelloDiSempreColPosto() = Foglio {
    SceltaDelModello(DelPosto.map { RigaModello(it.id, it.nome, ModelloClaude.di(it.id)?.adatto, it.consumo, tempo(it)) }, DelPosto[0].id, SPIEGA_COL_POSTO) {}
}

@PreviewTest
@Aspetti
@Composable
fun IlTetto() = Foglio { SceltaDelTetto(20) {} }
