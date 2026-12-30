package red.filo.app.aree.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.android.tools.screenshot.PreviewTest
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.PaginaBreve
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

private val Comune = Come("https://www.comune.lodi.it/mensa", "Iscrizione alla mensa", quanto = null, disegnata = true)

/** I colori di un sito sono i suoi, anche col tema scuro. */
@Composable
private fun UnSito() = Column(Modifier.fillMaxSize().background(Color(0xFFFFFFFF)).padding(16.dp)) {
    BasicText("Iscrizione alla mensa", style = TextStyle(Color(0xFF003366), 24.sp, FontWeight.Bold))
    repeat(14) { BasicText("Il servizio di refezione è rivolto a chi frequenta le scuole dell'infanzia e primarie. La domanda si presenta entro il 31 gennaio.", Modifier.padding(top = 12.dp), style = TextStyle(Color(0xFF222222), 16.sp)) }
}

@Composable
private fun Prova(
    come: Come = Comune,
    incognito: Boolean = false,
    tirata: Float = 0f,
    menu: Menu? = null,
    barra: @Composable (invito: String) -> Unit = { Barra(remember { Bozza() }, {}, Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp), invito = it) },
    appoggiati: @Composable (Dp) -> Unit = {},
) = AmbienteFilo(remember { Bozza() }) {
    val ambiente = LocalAmbiente.current
    remember { menu?.let { ambiente.apri(it, Rect(60f, 2100f, 800f, 2200f)) } }
    DisegnoPagina(come, incognito, { tirata }, null, appoggiati, { barra(invito(come, incognito, quanteLettere())) }) {
        come.errore?.let { PaginaCheManca(it, Rimedi({}, {}, {}, {})) } ?: UnSito()
    }
}

@PreviewTest @AspettiInteri @Composable
fun UnaPagina() = Prova()

@PreviewTest @AspettiInteri @Composable
fun NonSicuraEDalNomeLungo() = Prova(Comune.copy(indirizzo = "http://accesso.sicuro.banca.it.pagina-di-servizio.truffa.ru/", sicura = false, quanto = 0.6f), incognito = true, tirata = 0.8f)

@PreviewTest @AspettiInteri @Composable
fun InIncognitoColVideoFermo() = Prova(incognito = true) { RigaDellAvviso(Avviso("f", Avviso.Ordine.AVVISO, "Fermate 5 finestre · Apri l'ultima") {}) {} }

/** Il sito che l'ha aperta la riempie da sé: di un indirizzo non ce n'è, e la barra lo dice. */
@PreviewTest @AspettiInteri @Composable
fun UnaFinestraSenzaIndirizzo() = Prova(Come("", "Accedi", disegnata = true, quanto = null, di = "offerte-del-giorno.com"), incognito = true) {
    RigaDellAvviso(Avviso("s", Avviso.Ordine.SCARICO, "manuale.pdf · Resta nel telefono anche dopo l'incognito · Apri") {}) {}
}

@PreviewTest @AspettiInteri @Composable
fun UnFileCheScende() = Prova { RigaDellAvviso(Avviso("s", Avviso.Ordine.SCARICO, "manuale.pdf · 3 di 12 MB", quanto = 0.25f)) {} }

@PreviewTest @AspettiInteri @Composable
fun IlSitoVuoleLaFotocamera() = Prova { RigaDellAvviso(Avviso("p", Avviso.Ordine.DOMANDA, "Vuole la fotocamera", di = "comune.lodi.it", risposte = listOf("Solo questa volta", "Sempre", "No").map { VoceDiMenu(it) {} })) {} }

@PreviewTest @AspettiInteri @Composable
fun ChiedePrimaDiMandare() = Prova { RigaDellAvviso(Avviso("m", Avviso.Ordine.DOMANDA, "Per rispondere mando il testo di questa pagina al modello", di = "intesasanpaolo.com", risposte = listOf("Manda", "No").map { VoceDiMenu(it) {} })) {} }

@PreviewTest @AspettiInteri @Composable
fun LaRispostaSuCioCheLeggi() = Prova { alPiu ->
    val risposta = CosaNelFilo.Risposta("La domanda si presenta entro il **31 gennaio**. La pagina non dice quanto costa: di solito dipende dall'ISEE, ma questo non viene dalla pagina.", finita = true, haLetto = true)
    RispostaSulPosto(Qui("entro quando?", listOf(Evento(1, 0, risposta))), alPiu, null, {}, {})
}

@PreviewTest @AspettiInteri @Composable
fun FiloCiLavora() = Prova { RigaDellAvviso(Avviso(Pagina.GUIDA, Avviso.Ordine.DOMANDA, "Scrivo Persone: 2, Orario: 21:00 · Ferma") {}) {} }

/** Più lunga dello spazio che ha: scorre, e le risposte restano raggiungibili. */
@PreviewTest @AspettiInteri @Composable
fun FiloChiedeUnSiLungo() = Prova { alPiu ->
    val testo = "Premo «Invia la domanda» su lodi.it?\nCon scritto:\n" + listOf("Nome: Ada", "Cognome: Inventata", "Classe: 3B", "Giorni: lunedì, martedì e giovedì", "Dieta: senza glutine", "Telefono: 333 000 111", "Note: esce alle 13, la viene a prendere la nonna", "Indirizzo: via Finta 12").joinToString("\n")
    RigaDellAvviso(Avviso(Pagina.GUIDA, Avviso.Ordine.DOMANDA, testo, di = "Filo", risposte = listOf("Sì", "No").map { VoceDiMenu(it) {} }), alPiu) {}
}

@PreviewTest @AspettiInteri @Composable
fun CercaNellaPagina() = Prova(
    Comune.copy(trovati = Trovati("mensa", 2, 14)),
    barra = { Barra(remember { Bozza(Bozza.Contenuto("mensa")) }, {}, Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp), invito = "Cerca nella pagina") },
) { RigaDeiTrovati(Trovati("mensa", 2, 14), Menu("mensa")) {} }

@PreviewTest @AspettiInteri @Composable
fun LaBarraSottile() = Prova(barra = { BarraSottile(it, Menu("")) {} })

@PreviewTest @AspettiInteri @Composable
fun IlMenuDellaPagina() = Prova(
    menu = Menu(
        "https://www.comune.lodi.it/mensa", "La connessione è protetta",
        listOf("Avanti", "Cerca nella pagina", "Condividi", "Copia indirizzo", "Incolla", "Altro").map { VoceDiMenu(it) {} },
    ),
)

@PreviewTest @AspettiInteri @Composable
fun StaArrivandoUnaCheSiRicorda() = Prova(Comune.copy(quanto = 0.3f, disegnata = false))

@PreviewTest @AspettiInteri @Composable
fun SitoCheNonEsiste() = Prova(Comune.copy(indirizzo = "https://caldaie-rosi.it/", errore = Errore.NonEsiste("https://caldaie-rosi.it/")))

@PreviewTest @AspettiInteri @Composable
fun SenzaRete() = Prova(Comune.copy(errore = Errore.SenzaRete("Testo", 1_767_000_000_000)))

@PreviewTest @AspettiInteri @Composable
fun CertificatoNonValido() = Prova(Comune.copy(indirizzo = "https://banca.it/", sicura = false, errore = Errore.NonSicuro("https://banca.it/", truffa = false)))

@PreviewTest @AspettiInteri @Composable
fun LePagineDiUnGiorno() = AmbienteFilo(remember { Bozza() }) {
    val righe = listOf("Bilocale in centro con balcone, secondo piano senza ascensore", "Caldaie Rosi, ricambi", "Iscrizione alla mensa").mapIndexed { i, t ->
        PaginaBreve(i + 1L, 1_767_000_000_000 - i * 3_600_000L, "2025-12-29", "https://esempio.it/$i", "esempio.it", t, false)
    }
    ElencoDelGiorno("2025-12-29", righe, mapOf(2L to righe[1]), { Menu(it.titolo) }, {}, {})
}
