package red.filo.app.aree.riquadro

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.tooling.preview.PreviewParameterProvider
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.aree.casa.DisegnoCasa
import red.filo.app.aree.casa.FotoDelTelefono
import red.filo.app.aree.casa.NellaRiga
import red.filo.app.aree.casa.StatoDellaCasa
import red.filo.app.aree.casa.VistaDellaCasa
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.InCalendario
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.LocalSfondoScuro
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.RiquadroInCasa
import red.filo.app.comune.contratti.RiquadroInCasa.Dove
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private fun il(testo: String) = LocalDateTime.parse(testo).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
private val Adesso = il("2026-12-30T10:20")
private const val ORA = 3_600_000L

/** Ciò che il modello ha risposto alle quindici richieste del banco: quella dei passi del telefono non ha un riquadro. */
private val Risposte = listOf(
    "Il prossimo impegno" to """[[{"parte":"impegno","quanti":1}]]""",
    "Ora e meteo" to """[[{"misura":"enorme","parte":"ora"}],[{"colore":"tenue","parte":"meteo","citta":"Roma","lat":41.9,"lon":12.5,"quando":"adesso"}]]""",
    "Meteo Lodi domani" to """[[{"misura":"grande","parte":"meteo","citta":"Lodi","lat":45.3,"lon":9.5,"quando":"domani"}]]""",
    "Partenza per la Grecia" to """[[{"misura":"grande","parte":"conto","verso":"2027-08-14","nome":"Partenza per la Grecia"}]]""",
    "Bitcoin in euro" to """[[{"misura":"grande","parte":"quotazione","di":"BTC","in":"EUR"}]]""",
    "Euro dollaro e batteria" to """[[{"misura":"grande","parte":"quotazione","di":"EUR","in":"USD"}],[{"colore":"tenue","parte":"batteria"}]]""",
    "Chiama la nonna" to """[[{"misura":"grande","parte":"testo","testo":"Chiama la nonna!"}]]""",
    "Lista per la valigia" to """[[{"parte":"passi","passi":[{"testo":"Passaporto","fatto":true},{"testo":"Caricatore"},{"testo":"Costume"}]}]]""",
    "Ora e data" to """[[{"misura":"enorme","parte":"ora","secondi":true}],[{"colore":"tenue","parte":"data"}]]""",
    "Impegni e ora" to """[[{"parte":"impegno","quanti":3}],[{"misura":"piccola","colore":"tenue","parte":"ora"}]]""",
    "Ore New York Tokyo" to """[[{"misura":"grande","parte":"ora","fuso":"America/New_York","citta":"New York"},{"misura":"grande","parte":"ora","fuso":"Asia/Tokyo","citta":"Tokyo"}]]""",
    "Meteo di Torino" to """[[{"misura":"grande","parte":"meteo","citta":"Torino","lat":45.1,"lon":7.7,"quando":"adesso"}]]""",
    "Buongiorno utile" to """[[{"misura":"enorme","parte":"ora"}],[{"colore":"tenue","parte":"data"}],[{"misura":"grande","parte":"meteo","citta":"Roma","lat":41.9,"lon":12.5,"quando":"oggi"}],[{"colore":"accento","parte":"impegno","quanti":2}]]""",
    "Ora" to """[[{"misura":"grande","parte":"ora"}]]""",
)

private val COME = mapOf("Ora e data" to ("centro" to "nessuno"), "Ora" to ("centro" to "velo"), "Euro dollaro e batteria" to ("sparso" to "bordo"))

private val Tutti = Risposte.map { (nome, righe) ->
    val (lato, fondo) = COME[nome] ?: ("sinistra" to "nessuno")
    leggiDescrizione("""{"nome":"$nome","allinea":"$lato","fondo":"$fondo","righe":$righe}""")
}

private fun tempo(gradi: List<Int>, segno: (Int) -> String) = JSONObject().put("ore", JSONArray(gradi.mapIndexed { i, g -> JSONArray(listOf(il("2026-12-30T10:00") + i * ORA, g.toDouble(), segno(i))) }))

private val Buoni = Istante(
    Adesso,
    dati = mapOf(
        "meteo 41.9 12.5" to Dato(tempo(List(40) { 9 + it % 6 }) { if (it >= 7) "lightrain" else "partlycloudy_day" }, Adesso, Adesso + ORA),
        "meteo 45.3 9.5" to Dato(tempo(List(40) { it % 5 - 1 }) { "fog" }, Adesso, Adesso + ORA),
        // Non arriva più da ieri sera.
        "meteo 45.1 7.7" to Dato(tempo(List(40) { 2 }) { "cloudy" }, il("2026-12-29T22:40"), Adesso, falliti = 3, tentato = Adesso),
        "cambio BTC EUR" to Dato(JSONObject().put("valore", 74_213.4), Adesso, Adesso + ORA),
        "cambio EUR USD" to Dato(JSONObject().put("valore", 1.1743).put("giorno", "2026-12-29"), Adesso, Adesso + ORA),
    ),
    // Un titolo scritto da altri, col codice dentro: sono lettere.
    eventi = listOf(
        InCalendario(1, "<b onclick=\"alert(1)\">Dentista</b> {{togli}}", il("2026-12-30T16:30"), il("2026-12-30T17:00"), false, "via Roma 44", false),
        InCalendario(2, "Capodanno", il("2027-01-01T00:00"), il("2027-01-02T00:00"), true, null, false),
        InCalendario(3, "Riunione straordinaria di condominio con l'amministratore nuovo e i tecnici della caldaia", il("2027-01-04T21:00"), il("2027-01-04T22:00"), false, "piazza San Giovanni in Laterano 114", false),
    ),
    batteria = 82,
)

private class Disegnato(val d: Descrizione, dove: Dove) : RiquadroInCasa {
    override val dove = MutableStateFlow<Dove?>(dove)
    override fun lasciata(cosa: CosaTrascinabile, dove: Dove) = Unit
    override fun eLui(cosa: CosaTrascinabile) = false
    @Composable override fun Disegno(modifier: Modifier) = DisegnoRiquadro(d, Buoni, modifier)
}

@Composable
private fun InCasa(d: Descrizione, dove: Dove = Dove.SOPRA, riga: NellaRiga? = null) {
    val contesto = LocalContext.current
    val quattro = remember { listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) } }
    val casa = remember {
        val area = object : Area { override val nome = "riquadro"; override fun riquadro(servizi: Servizi) = Disegnato(d, dove) }
        StatoDellaCasa(ServiziFinti(contesto, listOf(area), app = AppFinte(quattro)))
    }
    FotoDelTelefono { scuro -> AmbienteFilo(casa.servizi.bozza, sfondo = null) { DisegnoCasa(casa, VistaDellaCasa(quattro, riga), scuro) } }
}

class Quali : PreviewParameterProvider<Int> { override val values = Tutti.indices.asSequence() }

@PreviewTest
@AspettiInteri
@Composable
fun RiquadriInCasa(@PreviewParameter(Quali::class) quale: Int) = InCasa(Tutti[quale])

@PreviewTest
@AspettiInteri
@Composable
fun RiquadroSottoLaRiga() = InCasa(Tutti[1], Dove.SOTTO, NellaRiga("Dentista, via Roma 44 · Portami"))

/** «Quanti passi ho fatto oggi», e «il meteo di Torino e le azioni Apple»: nel filo Filo dice cosa manca. */
@PreviewTest
@Aspetti
@Composable
fun CioCheIlRiquadroNonSaMostrare() = Foglio {
    Column {
        MessaggioDelFilo(CosaNelFilo.Azione("Nel riquadro non so ancora mostrare: passi fatti. Posso metterci una lista di cose da spuntare."), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Nel riquadro non so ancora mostrare: azioni in borsa. La cosa più vicina: Meteo di Torino", seguiti = listOf(guarda(Tutti[11], "Guardalo"))), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Tolto dalla casa il riquadro «Ora e meteo»", Disfa("togli_riquadro", "", RIMETTI)), alSeguito = {})
    }
}

/** Quattro righe su uno schermo basso: rimpicciolisce, e poi lascia il posto. Le app e la barra restano dove sono. */
@PreviewTest
@Preview(name = "basso", widthDp = 411, heightDp = 420)
@Preview(name = "bassissimo", widthDp = 411, heightDp = 300)
@Composable
fun RiquadroSuUnoSchermoBasso() = InCasa(Tutti[12], riga = NellaRiga("Dentista, via Roma 44 · Portami"))

@Composable
private fun Prima(d: Descrizione?, avviso: String?, lavora: Boolean = false, i: Istante = Buoni) {
    val bozza = remember { Bozza() }
    FotoDelTelefono { scuro ->
        AmbienteFilo(bozza, sfondo = null) {
            CompositionLocalProvider(LocalSfondoScuro provides scuro) {
                Vista(d, i, avviso, lavora, eQuello = false) { Barra(bozza, {}, Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp), invito = "Cosa cambio?") }
            }
        }
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun AnteprimaDelRiquadroConLaNota() = Prima(Tutti[1], "Ho messo il meteo di Roma: qual è la tua città?")

@PreviewTest
@AspettiInteri
@Composable
fun AnteprimaCheAspettaIlPermesso() = Prima(Tutti[9], null, i = Buoni.copy(calendario = false))

@PreviewTest
@AspettiInteri
@Composable
fun AnteprimaMentreLoCambia() = Prima(Tutti[4], null, lavora = true, i = Istante(Adesso))
