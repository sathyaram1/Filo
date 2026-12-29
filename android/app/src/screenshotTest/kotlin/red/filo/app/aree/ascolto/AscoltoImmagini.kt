package red.filo.app.aree.ascolto

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.archivio.RigaTempo
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.finti.ServiziFinti

private val Giorno: LocalDate = LocalDate.of(2026, 3, 11)
private fun alle(ore: Int, minuti: Int) = Giorno.inizio() + (ore * 60 + minuti) * 60_000L

private fun riga(id: Long, app: String, quando: Long, testo: String?, chi: String? = null, titolo: String? = null) = RigaNotifica(
    id = id, chiave = "$id", pacchetto = app, app = app, canale = "Messaggi", conversazione = chi, mittente = chi, titolo = titolo, testo = testo,
    coperta = false, quando = quando, giorno = "$Giorno", suonata = true,
)

private val Righe = listOf(
    riga(1, "Negozio Finto", alle(8, 5), "Il pacco 2 di 3 arriva fra le 9 e le 13", titolo = "Consegna").copy(fine = Fine.TOLTA, toltaIl = alle(8, 9), esito = Esito.SUONA),
    riga(2, "Negozio Finto", alle(9, 40), "Download completato", titolo = "catalogo.pdf").copy(esito = Esito.SENZA_SUONO),
    riga(8, "Supermercato Finto", alle(9, 50), "Solo oggi, tre per due su tutta la pasta", titolo = "Sconti del weekend").copy(esito = Esito.DA_PARTE, fine = Fine.NON_SI_SA),
    riga(3, "Banca Finta", alle(10, 12), null).copy(coperta = true, riservata = Riservata.BANCA, canale = null),
    riga(4, "Telefono", alle(12, 32), "Chiamata persa", chi = "Scuola Inventata").copy(fine = Fine.TOLTA, toltaIl = alle(12, 33), giudizio = Giudizio.DOVEVA_SUONARE),
    riga(5, "Chat Finta", alle(13, 58), "Ciao! Domani riesci a passare?", chi = "Lia Inventata").copy(fine = Fine.APERTA, apertaIl = alle(14, 14)),
    riga(6, "Chat Finta", alle(14, 1), "Il codice del portone è [codice coperto]", chi = "Lia Inventata").copy(coperta = true, fine = Fine.APERTA, apertaIl = alle(14, 14)),
    riga(7, "Chat Finta", alle(14, 10), "Se fai tardi avvisami, tanto fino alle otto sono in casa e la cena si scalda in un attimo, non serve che porti niente", chi = "Lia Inventata"),
)
private val Buchi = listOf(
    RigaBuco(1, alle(11, 0), alle(12, 5), Causa.CHIUSO),
    RigaBuco(2, alle(15, 10), alle(17, 5), Causa.TELEFONO_SPENTO),
)

@PreviewTest
@AspettiInteri
@Composable
fun ElencoDiUnGiorno() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    AmbienteFilo(servizi.bozza) { Elenco(servizi, Giorno, Righe, Buchi, aperti = listOf("di Chat Finta Lia Inventata")) }
}

@PreviewTest
@Aspetti
@Composable
fun RigaDelGiornoEVociDellaPagina() = Foglio {
    val tempi = listOf(RigaTempo(RigaTempo.Cosa.ARRIVO, true, 52, 1200, 340), RigaTempo(RigaTempo.Cosa.ARRIVO, false, 12, 3000, 4200))
    Column {
        MessaggioDelFilo(CosaNelFilo.Gruppo(titoloDelGiorno(Righe, Buchi.take(1)), Righe.size, emptyList(), "$Giorno", "notifiche", soloQui = true))
        RigaDiTesto("Notifiche nel filo", valore = "Acceso") {}
        RigaDiTesto("Notifiche al giorno, in media", valore = "64, su 5 giorni") {}
        RigaDiTesto("Tempo per riceverne una", valore = tempi(tempi, RigaTempo.Cosa.ARRIVO)) {}
        RigaDiTesto("Tempo per toglierne una", valore = tempi(tempi, RigaTempo.Cosa.TOLTA)) {}
        RigaDiTesto("App che non registro", valore = "Nessuna") {}
    }
}
