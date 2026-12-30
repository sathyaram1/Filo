package red.filo.app

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.aree.ascolto.Elenco
import red.filo.app.aree.filo.StatoDelFilo
import red.filo.app.aree.filo.VoceDelFilo
import red.filo.app.aree.filo.voci
import red.filo.app.aree.ricerca.Comandi
import red.filo.app.aree.ricerca.Elenco
import red.filo.app.aree.ricerca.Motore
import red.filo.app.aree.ricerca.Righe
import red.filo.app.aree.ricerca.immagine
import red.filo.app.aree.sopraleapp.Discorso
import red.filo.app.aree.sopraleapp.InBasso
import red.filo.app.aree.sopraleapp.LaRisposta
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.DaDire
import red.filo.app.comune.componenti.IconaColNome
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.DaAccettare
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.Tratto
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.comune.contratti.dichiarazione
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.MicrofonoFinto
import red.filo.app.finti.PermessiFinti
import red.filo.app.finti.ServiziFinti

// Le immagini della pagina di Filo nel Play Store: i pezzi veri, con persone, app e numeri inventati, e nessun marchio di
// altri. Le porta in android/play/immagini `npm run android:immagini -- play`, che le prende per nome.

@Preview(name = "vetrina", device = "spec:width=1080px,height=1920px,dpi=420")
annotation class Schermata

private val Oggi = LocalDate.of(2026, 12, 22)
private fun alle(ore: Int, minuti: Int) = Oggi.atTime(ore, minuti).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

private val Colori = listOf(0xFF4F7A6B, 0xFFB8703C, 0xFF5B6E9E, 0xFF9A4F5E)

private class IconaInventata(private val colore: Color) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() {
        drawRoundRect(colore, cornerRadius = CornerRadius(size.width * 0.28f))
        drawCircle(Color.White.copy(alpha = 0.85f), radius = size.width * 0.2f)
    }
}

@Composable
private fun NelFilo(eventi: List<Evento>, microfono: MicrofonoFinto? = null) {
    val contesto = LocalContext.current
    val stato = remember { StatoDelFilo(ServiziFinti(contesto)) }
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.weight(1f), Arrangement.Bottom) {
                voci(Tratto(eventi, dallInizio = true, finoAllaFine = true), emptyMap()).forEach { VoceDelFilo(it, Oggi, stato, listOf(AzioneFinta()), null, arrivo = false) }
            }
            Barra(bozza, {}, Modifier.padding(16.dp), microfono = microfono)
        }
    }
}

@PreviewTest
@Schermata
@Composable
fun Vetrina1Casa() = Box(
    Modifier.fillMaxSize().background(Color(0xFFDDE7EC)).drawBehind {
        drawCircle(Color(0xFFF4D9A8), size.width * 0.13f, Offset(size.width * 0.72f, size.height * 0.24f))
        drawCircle(Color(0xFFB9CBBE), size.width, Offset(size.width * 0.15f, size.height * 0.95f))
        drawCircle(Color(0xFF9FB4A4), size.width, Offset(size.width * 0.95f, size.height * 1.08f))
    },
) {
    AmbienteFilo(remember { Bozza() }, sfondo = null) {
        Column(Modifier.fillMaxSize().padding(12.dp), Arrangement.spacedBy(8.dp, Alignment.Bottom)) {
            Row { listOf("Telefono", "Messaggi", "Fotocamera", "Orari dei treni").forEachIndexed { i, nome -> IconaColNome(nome, IconaInventata(Color(Colori[i])), Modifier.weight(1f)) {} } }
            Barra(remember { Bozza() }, {}, microfono = remember { MicrofonoFinto(Ascolto.Riposo) })
        }
    }
}

private fun voce(tipo: TipoDiVoce, nome: String, sotto: String? = null) =
    VoceDiRicerca("$tipo", "$nome $sotto", tipo, nome, sotto, Icona.App("finta"), peso = 0.0, apri = Apertura.App("finta", "Principale"))

@PreviewTest
@Schermata
@Composable
fun Vetrina2Trova() {
    val bozza = remember { Bozza(Bozza.Contenuto("ross")) }
    val telefono = listOf(
        voce(TipoDiVoce.PERSONA, "Marta Rossi", "Telefono"), voce(TipoDiVoce.PERSONA, "Dino Rossini", "Messaggi · Idraulica Prova"), voce(TipoDiVoce.APP, "Rosso di sera"),
        voce(TipoDiVoce.FILO, "Preventivo di Rossi per il bagno, con e senza doccia", "12 dicembre"),
    )
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize().padding(12.dp), Arrangement.spacedBy(8.dp, Alignment.Bottom)) {
            Elenco(Righe(bozza.contenuto.value, Motore(telefono).cerca("ross")), Comandi(icona = { if (it.tipo == TipoDiVoce.APP) IconaInventata(Color(Colori[3])) else immagine(it.copy(icona = null)) }))
            Barra(bozza, {})
        }
    }
}

@PreviewTest
@Schermata
@Composable
fun Vetrina3Chiedi() = NelFilo(
    listOf(
        Evento(1, alle(9, 40), CosaNelFilo.Domanda("Quale dei due preventivi conviene?", listOf(Allegato.File("content://1", "preventivi-bagno.pdf", "application/pdf")))),
        Evento(
            2, alle(9, 40),
            CosaNelFilo.Risposta(
                "Il **secondo**, se la doccia ti basta: costa 640 euro in meno e finisce una settimana prima.\n\n" +
                    "| | Primo | Secondo |\n|---|---|---|\n| Prezzo | 4.180 € | 3.540 € |\n| Giorni | 12 | 7 |\n| Vasca | sì | no |\n\n" +
                    "Nel secondo non è compreso lo **smaltimento** dei vecchi sanitari: chiedi quanto costa prima di firmare.",
                finita = true,
            ),
        ),
    ),
)

@PreviewTest
@Schermata
@Composable
fun Vetrina4Fai() = NelFilo(
    listOf(
        Evento(1, alle(12, 31), CosaNelFilo.Domanda("timer 10 minuti per la pasta")),
        Evento(2, alle(12, 31), CosaNelFilo.Azione("Chiesto all'orologio: timer di 10 minuti, pasta, finisce alle 12:41")),
        Evento(3, alle(12, 50), CosaNelFilo.Domanda("non disturbare fino alle 14")),
        Evento(4, alle(12, 50), CosaNelFilo.Azione("«Non disturbare» acceso fino alle 14:00", Disfa(AzioneFinta().nome, "1"))),
        Evento(5, alle(21, 4), CosaNelFilo.Domanda("svegliami domani alle 7 e mezza")),
        Evento(6, alle(21, 4), CosaNelFilo.Azione("Chiesta all'orologio: sveglia domani alle 7:30")),
        Evento(7, alle(21, 6), CosaNelFilo.Domanda("fammi un po' di luce")),
        Evento(8, alle(21, 6), CosaNelFilo.Azione("Torcia accesa", Disfa(AzioneFinta().nome, "1"))),
    ),
)

private fun riga(id: Long, app: String, quando: Long, testo: String?, chi: String? = null, titolo: String? = null) = RigaNotifica(
    id = id, chiave = "$id", pacchetto = app, app = app, canale = "Messaggi", conversazione = chi, mittente = chi, titolo = titolo, testo = testo,
    coperta = false, quando = quando, giorno = "$Oggi", suonata = true,
)

@PreviewTest
@Schermata
@Composable
fun Vetrina5Notifiche() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    val righe = listOf(
        riga(1, "Corriere Prova", alle(8, 5), "Il pacco arriva fra le 9 e le 13", titolo = "Consegna").copy(fine = Fine.TOLTA, toltaIl = alle(8, 9)),
        riga(2, "Banca Prova", alle(10, 12), null).copy(coperta = true, riservata = Riservata.BANCA, canale = null),
        riga(3, "Scuola Prova", alle(11, 30), "Riunione giovedì alle 17", titolo = "Avviso"),
        riga(4, "Chat Prova", alle(13, 58), "Ciao! Domani riesci a passare?", chi = "Lia Verdi"),
        riga(5, "Chat Prova", alle(14, 10), "Se fai tardi avvisami, fino alle otto sono in casa", chi = "Lia Verdi"),
        riga(6, "Meteo Prova", alle(15, 0), "Pioggia dalle 17 alle 19", titolo = "Oggi"),
    )
    AmbienteFilo(servizi.bozza) { Elenco(servizi, Oggi, righe, emptyList(), aperti = listOf("di Chat Prova Lia Verdi")) }
}

@PreviewTest
@Schermata
@Composable
fun Vetrina6SopraLeApp() {
    val contesto = LocalContext.current
    val servizi = remember { ServiziFinti(contesto) }
    val bozza = remember { Bozza() }
    val domanda = Evento(1, alle(11, 4), CosaNelFilo.Domanda("36 per 7,40 meno il 15%"))
    val seguito = listOf(Evento(2, alle(11, 4), CosaNelFilo.Risposta("**226,44 €**\n\n36 × 7,40 fa 266,40, meno il 15%", finita = true, domanda = 1)))
    Box(Modifier.fillMaxSize().background(Color.White)) {
        Column(Modifier.padding(20.dp), Arrangement.spacedBy(20.dp)) {
            listOf("Ordini Prova", "Buongiorno, ci servono 36 tazze da 7,40 €. Lo sconto del 15% vale ancora?", "Quanto viene in tutto?").forEach { BasicText(it, style = TextStyle(Color.Black, 17.sp)) }
        }
        AmbienteFilo(bozza, sfondo = null) { InBasso({}, barra = { Barra(bozza, {}, it) }) { LaRisposta(servizi, Discorso(domanda, seguito)) {} } }
    }
}

@PreviewTest
@Schermata
@Composable
fun Vetrina7Parla() = NelFilo(
    listOf(
        Evento(1, alle(18, 20), CosaNelFilo.Domanda("Cosa faccio con mezza zucca e del riso?")),
        Evento(2, alle(18, 20), CosaNelFilo.Risposta("Un **risotto alla zucca**, 30 minuti:\n\n1. rosola la zucca a dadini con una cipolla\n2. tosta il riso, poi aggiungi il brodo poco alla volta\n3. spegni e manteca con burro e formaggio", finita = true)),
    ),
    remember { MicrofonoFinto(Ascolto.InAscolto(true, "E se non ho il brodo"), 0.7f) },
)

@PreviewTest
@Schermata
@Composable
fun Vetrina8Permessi() {
    val cosa = Permesso.PERSONE.dichiarazione!!
    NelFilo(listOf(Evento(1, alle(9, 12), CosaNelFilo.Domanda("chiama Marta"))))
    AmbienteFilo(remember { Bozza() }, sfondo = null) {
        DaDire(remember { object : Permessi by PermessiFinti() { override val daDire = MutableStateFlow<DaAccettare?>(DaAccettare(cosa) {}) } })
    }
}

/** L'immagine larga in cima alla pagina del Play Store. */
@PreviewTest
@Preview(name = "vetrina", device = "spec:width=1024px,height=500px,dpi=160")
@Composable
fun VetrinaGrafica() = Row(
    Modifier.fillMaxSize().background(colorResource(R.color.fondo_icona)).padding(horizontal = 72.dp),
    Arrangement.spacedBy(24.dp), Alignment.CenterVertically,
) {
    Image(painterResource(R.drawable.icona_filo), null, Modifier.size(430.dp))
    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
        BasicText("Filo", style = Tema.testo.copy(color = Color(0xFFF1E7D6), fontSize = 104.sp, lineHeight = 112.sp, fontWeight = FontWeight.SemiBold))
        BasicText("Scrivi cosa vuoi fare.", style = Tema.testo.copy(color = Color(0xFFF1E7D6), fontSize = 38.sp, lineHeight = 46.sp))
    }
}
