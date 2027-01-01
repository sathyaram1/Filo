package red.filo.app.aree.usaleapp

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoDelGesto
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.contratti.PassoInApp
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.finti.ServiziFinti

private const val TRENI = "finta.trenifinti"
private val Passi = CosaNelFilo.Gruppo("Filo lavora in Treni Finti", 3, listOf("Apro Treni Finti", "Scrivo «Bologna» in «Arrivo», poi tocco «Cerca»", "Tocco «Regionale 4512»"))
private fun voci(vararg nomi: String) = nomi.map { VoceDiMenu(it) {} }

/** Le parole sono quelle vere: le scrive il codice. */
@PreviewTest
@Aspetti
@Composable
fun UnCompitoInUnApp() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Domanda("guarda su Treni Finti il primo treno per Bologna domattina"))
        MessaggioDelFilo(CosaNelFilo.Azione("Uso Treni Finti: cerco i treni per Bologna di domani mattina, e non compro niente"))
        MessaggioDelFilo(Passi.copy(quanti = 2, righe = Passi.righe.take(2)), giaAperto = true, sotto = SottoIlMessaggio("Tocco «Regionale 4512»", voci("Ferma"), chiede = false))
        MessaggioDelFilo(Passi, sotto = SottoIlMessaggio("Treni Finti vuole la password: scrivila tu", voci("Continua", "Basta così"), chiede = false))
    }
}

@PreviewTest
@Aspetti
@Composable
fun ComeEFinito() = Foglio {
    val fine = ComeAndata(listOf(PassoInApp(0, "Chat Finta", "Toccato «Invia»", EsitoDelGesto.FATTO, pesante = true)))
    val r = CompitoApp.Richiesto("", "", true, TRENI, true)
    val seguiti = listOf(UsaApp.apri(TRENI), UsaApp.rifai(r), UsaApp.mandato(1))
    Column {
        MessaggioDelFilo(CosaNelFilo.Azione(ComeAndata(emptyList()).inFine(null, "Il primo è il Regionale delle 7:52, arriva alle 9:10 e costa 9,85 €", null), tocco = seguiti[0], seguiti = seguiti), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione(fine.inFine("arrivo alle 9:10", "", null), tocco = seguiti[0], seguiti = listOf(UsaApp.annulla(TRENI, emptyList())) + seguiti), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione(fine.inFine(null, "", "Mi hai fermato"), tocco = seguiti[0], seguiti = seguiti), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Per farlo dovrei usare Treni Finti al posto tuo, ed è spento", seguiti = listOf(UsaApp.accendi(r, "Accendi"), UsaApp.apri(TRENI, "Apri Treni Finti")), daScegliere = true), alSeguito = {})
    }
}

@PreviewTest
@Aspetti
@Composable
fun LaRigaNellaPaginaDiFilo() = Foglio {
    Column {
        RigaDiTesto("Usa le altre app al posto mio", sotto = costoDetto(costoDi(Offerto("SONNET", "Sonnet", 2_000_000, 10_000_000)), "SONNET"), valore = "Spento", intera = true) {}
        RigaDiTesto("Rifai: guarda su Treni Finti il primo treno per Bologna domattina", sotto = "Treni Finti") {}
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun CosaHoMandato() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    AmbienteFilo(servizi.bozza) {
        PaginaMandato(
            listOf(
                Invio("Treni Finti", "Oggi è 2026-12-31. L'utente ha scritto: «guarda su Treni Finti il primo treno per Bologna domattina»\nQuesta è la schermata.\nApp: Treni Finti. Schermata: Dove vuoi andare?\n[2] campo «Arrivo», vuoto\n[3] pulsante «Cerca»", emptyList(), "Sonnet", 11_200),
                Invio("Treni Finti", "Scritto.\nApp: Treni Finti. Schermata: Treni per Bologna\nRegionale 4512 parte 7:52 arriva 9:10, 9,85 €", emptyList(), "Sonnet", 6_400),
            ),
        ) {}
    }
}
