package red.filo.app.aree.sopraleapp

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import java.time.ZoneId
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.INCOLLA_E_CHIEDI
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Evento
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.ServiziFinti

private val Undici = LocalDate.of(2026, 12, 22).atTime(11, 4).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

/** Un'app inventata sotto la barra, col suo colore: quello di Filo non deve confondersi con lei. Alla tastiera si fa solo il posto. */
@Composable
private fun Sopra(fondo: Color, bozza: Bozza = remember { Bozza() }, barra: @Composable () -> Unit) = Box(Modifier.fillMaxSize().background(fondo)) {
    val scritta = TextStyle(if (fondo == Chiara) Color.Black else Color.White, 17.sp)
    Column(Modifier.padding(16.dp)) {
        listOf("Salone Aurora", "Quanto fanno 36 pezzi a 7,40 € con il 15% di sconto?", "E giovedì alle 11 passi?").forEach { BasicText(it, Modifier.padding(vertical = 12.dp), style = scritta) }
    }
    Column {
        Box(Modifier.weight(1f)) { AmbienteFilo(bozza, sfondo = null) { barra() } }
        Box(Modifier.fillMaxWidth().height(300.dp).background(Tema.bordo), Alignment.Center) { BasicText("(tastiera)", style = Tema.testoTenue) }
    }
}

private val Chiara = Color(0xFFFFFFFF)
private val Scura = Color(0xFF0B141A)

@Composable
private fun ConLeRighe(fondo: Color) {
    val bozza = remember { Bozza() }
    Sopra(fondo, bozza) {
        InBasso({}, barra = { RigaDiTesto(INCOLLA_E_CHIEDI) {}; Barra(bozza, {}, it) }) {
            listOf("Giulia Bruni", "WhatsApp", "scrivi a Marta che", "Tutte le app").forEach { RigaDiTesto(it) {} }
        }
    }
}

@Composable
private fun ConLaRisposta(fondo: Color) {
    val servizi = ServiziFinti(LocalContext.current, listOf()).let { remember { it } }
    val bozza = remember { Bozza() }
    val domanda = Evento(1, Undici, CosaNelFilo.Domanda("36 per 7,40 meno il 15%, e accendi la luce in cucina"))
    val seguito = listOf(
        Evento(2, Undici, CosaNelFilo.Azione("Luce accesa in cucina", Disfa(AzioneFinta().nome, "cucina"), domanda = 1)),
        Evento(3, Undici, CosaNelFilo.Risposta("**226,44 €**\n\n266,40 meno il 15%", finita = true, domanda = 1)),
    )
    Sopra(fondo, bozza) { InBasso({}, barra = { Barra(bozza, {}, it) }) { LaRisposta(servizi, Discorso(domanda, seguito)) {} } }
}

@Composable
private fun Bloccato(fatta: DaBloccato.Fatta?, frase: String = "") {
    val contesto = LocalContext.current
    val stato = remember { DaBloccato(ServiziFinti(contesto)).apply { this.fatta = fatta; bozza.scrivi(frase); daSbloccare = frase.ifEmpty { null } } }
    Sopra(Scura, stato.bozza) { BarraDaBloccato(stato, {}, {}) }
}

@PreviewTest
@AspettiInteri
@Composable
fun RisultatiSopraUnAppChiara() = ConLeRighe(Chiara)

@PreviewTest
@AspettiInteri
@Composable
fun RisultatiSopraUnAppScura() = ConLeRighe(Scura)

@PreviewTest
@AspettiInteri
@Composable
fun RispostaSopraUnAppChiara() = ConLaRisposta(Chiara)

@PreviewTest
@AspettiInteri
@Composable
fun RispostaSopraUnAppScura() = ConLaRisposta(Scura)

@PreviewTest
@AspettiInteri
@Composable
fun BloccatoColTimer() = Bloccato(DaBloccato.Fatta("Timer di 12 minuti", "Chiesto all'orologio: timer di 12 minuti, finisce alle 20:42"))

@PreviewTest
@AspettiInteri
@Composable
fun BloccatoConLaTorcia() = Bloccato(DaBloccato.Fatta("Torcia accesa", disfa = "Spegni"))

@PreviewTest
@AspettiInteri
@Composable
fun BloccatoChiedeLoSblocco() = Bloccato(null, "scrivi a Marco che faccio tardi")
