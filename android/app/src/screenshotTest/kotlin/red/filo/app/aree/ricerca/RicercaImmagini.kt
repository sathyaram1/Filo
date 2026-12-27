package red.filo.app.aree.ricerca

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Risultati
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.finti.CasaFinta

// Il colore entra come Long: il costruttore con un Color il disegnatore delle immagini non lo trova.
private class Tonda(private val colore: Long) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() = drawCircle(Color(colore))
}

private fun voce(tipo: TipoDiVoce, nome: String, sotto: String? = null, peso: Double = 0.0) =
    VoceDiRicerca("$tipo", "$nome $sotto", tipo, nome, sotto, Icona.App("finta"), peso = peso, apri = Apertura.App("finta", "Principale"))

private val Telefono = listOf("WhatsApp", "Telegram", "Teams", "Telefono", "Mappe finte", "Brunch e colazioni", "Meteo").map { voce(TipoDiVoce.APP, it) } + listOf(
    voce(TipoDiVoce.PERSONA, "Giulia Bruni", "WhatsApp", peso = 2.0),
    voce(TipoDiVoce.PERSONA, "Mario Bruni", "Telefono"),
    voce(TipoDiVoce.PERSONA, "Bruno Carlo Alberto Della Provinciale di Sotto", "Messaggi · Impresa Edile Prova e Figli"),
    voce(TipoDiVoce.PERSONA, "Marco Rossi", "Messaggi · Edil Prova"),
    voce(TipoDiVoce.PERSONA, "Marco Rossi", "Messaggi · …8889"),
    voce(TipoDiVoce.CHAT, "Rossi migrazione", "Teams"),
    voce(TipoDiVoce.FILO, "Preventivo di Rossi per il bagno, con e senza doccia", "12 dicembre"),
) + LUOGHI.map { it.voce("intent:#Intent;end") }

private val Colori = listOf(0xFF3B7DD8, 0xFF2E9E5B, 0xFFB8503C, 0xFF7A5BB0).map(::Color)
private val Comandi = Comandi(tutteLeApp = {}, icona = { v -> if (v.tipo in listOf(TipoDiVoce.PERSONA, TipoDiVoce.FILO)) immagine(v.copy(icona = null)) else Tonda(Colori[v.nome.length % 4]) })

private class Fermi(private val righe: Righe) : Risultati {
    override val aperti = MutableStateFlow(true)

    @Composable
    override fun Righe(modifier: Modifier) = Elenco(righe, Comandi, modifier)
    override fun invio() {}
    override fun fuoco(dentro: Boolean) {}
}

/** La casa con ciò che si è scritto. Alla tastiera si fa solo il posto: la disegna Android. */
@Composable
private fun Casa(scritto: String, righe: (Bozza.Contenuto) -> Righe = { Righe(it, Motore(Telefono).cerca(scritto)) }, menu: Menu? = null) {
    val bozza = remember { Bozza(Bozza.Contenuto(scritto)) }
    AmbienteFilo(bozza) {
        val ambiente = LocalAmbiente.current
        remember { menu?.let { ambiente.apri(it, Rect(60f, 1300f, 800f, 1400f)) } }
        Column {
            Box(Modifier.weight(1f)) { CasaFinta(remember { Fermi(righe(bozza.contenuto.value)) }, bozza) }
            Box(Modifier.fillMaxWidth().height(300.dp).background(Tema.bordo), Alignment.Center) { BasicText("(tastiera)", style = Tema.testoTenue) }
        }
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun RisultatiSicuri() = Casa("giulai bru")

@PreviewTest
@AspettiInteri
@Composable
fun RisultatiIncerti() = Casa("ross")

@PreviewTest
@AspettiInteri
@Composable
fun RisultatiTanti() = Casa("te")

@PreviewTest
@AspettiInteri
@Composable
fun NessunRisultato() = Casa("Che differenza c'è fra mutuo fisso e variabile?")

@PreviewTest
@AspettiInteri
@Composable
fun CercaAncheFraLePersone() = Casa("Beatrice", { Righe(it, Motore(Telefono).cerca("Beatrice"), proponiPersone = true) })

@PreviewTest
@AspettiInteri
@Composable
fun BarraVuotaToccata() = Casa("", { Righe(it, ultime = Telefono.filter { v -> v.nome in listOf("Giulia Bruni", "WhatsApp", "Meteo", "Rossi migrazione") }, frase = Bozza.Contenuto("Quanto costa rifare il bagno se")) })

@PreviewTest
@AspettiInteri
@Composable
fun MenuDiUnaPersona() = Casa(
    "bruni",
    menu = Menu("Giulia Bruni", voci = listOf("Chiama", "Scrivi", "Altri modi", "Non mostrarlo più").map { VoceDiMenu(it) {} }, cosa = CosaTrascinabile("Giulia Bruni", Allegato.Testo("Giulia Bruni"))),
)
