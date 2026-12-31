package red.filo.app.aree.browserazioni

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Aspetti
import red.filo.app.Foglio
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu

private val Passi = CosaNelFilo.Gruppo("Filo lavora su trattoriadaemma.it", 3, listOf("Apro trattoriadaemma.it", "Leggo la pagina", "Scrivo Persone: 2, Orario: 21:00"))
private fun voci(vararg nomi: String) = nomi.map { VoceDiMenu(it) {} }

/** Le parole sono quelle vere: le scrive il codice. */
@PreviewTest
@Aspetti
@Composable
fun NelFiloMentreLavora() = Foglio {
    val prenota = Tasto(4, "invio", true, "Prenota", listOf("Persone" to "2", "Orario" to "21:00", "A nome di" to "Rossi"), intorno = "Riepilogo · Sabato 14 febbraio, sala interna · Si può disdire fino a due ore prima")
    Column {
        MessaggioDelFilo(CosaNelFilo.Domanda("prenotami il tavolo per due alle 21"))
        MessaggioDelFilo(Passi.copy(quanti = 2, righe = Passi.righe.take(2)), giaAperto = true, sotto = SottoIlMessaggio("Scrivo Persone: 2, Orario: 21:00\nHo fatto 33 passi su 40", voci("Continua", "Ferma"), chiede = false))
        MessaggioDelFilo(Passi, sotto = SottoIlMessaggio(conferma("trattoriadaemma.it", prenota, emptyList(), cambiata = false), voci("Sì", "No")))
        MessaggioDelFilo(Passi, sotto = SottoIlMessaggio("Hai toccato la pagina: continua tu, o fammi riprendere", voci("Riprendi", "Basta così"), chiede = false))
    }
}

@PreviewTest
@Aspetti
@Composable
fun IlSiELaRigaAllaFine() = Foglio {
    val paga = Tasto(1, ACQUISTO, true, "Paga ora", importo = "1000,00 €", cosa = "Biglietto per il museo")
    val registro = Registro().apply {
        partiti += Partito("trattoriadaemma.it", "«Prenota»", listOf("Persone" to "2", "Orario" to "21:00"), "")
        rifiutati += "«Iscriviti alle offerte»"
    }
    val apri = LavoraNelSito.apri("p", "https://trattoriadaemma.it/")
    Column {
        MessaggioDelFilo(Passi, sotto = SottoIlMessaggio(conferma("museo.it", paga, emptyList(), cambiata = true), voci("Sì", "No")))
        MessaggioDelFilo(CosaNelFilo.Azione(registro.inFine("trattoriadaemma.it", "Tavolo prenotato", "", null), tocco = apri, seguiti = listOf(apri)), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione(Registro().inFine("museo.it", null, "", "Mi hai fermato"), tocco = apri, seguiti = listOf(apri)), alSeguito = {})
    }
}
