package red.filo.app.aree.impegni

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Rect
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDateTime
import java.time.ZoneId
import red.filo.app.Aspetti
import red.filo.app.AspettiInteri
import red.filo.app.Foglio
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.RigaImpegno
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.VoceDiMenu

private fun il(testo: String) = LocalDateTime.parse(testo).atZone(ZoneId.systemDefault()).millis
private val Adesso = il("2026-12-28T10:00")

private val Ritiro = RigaImpegno("a", "Ritiro", il("2026-12-28T16:30"), fonti = """[{"chiave":"x","quando":1}]""", chat = "x")
private val Contratto = Ritiro.copy(chiave = "b", cosa = "Firma del contratto con Galli", quando = il("2026-12-31T14:00"), parole = "dopo pranzo", dedotta = true)
private val Call = Ritiro.copy(chiave = "c", cosa = "Call", quando = il("2026-12-28T16:00"), zona = "Europe/Lisbon Lisbona")

@Composable
private fun NellaCasa(testo: String, evidenza: String? = null) = RigaDiTesto(testo, evidenza = evidenza, righe = 3, alVia = {}) {}

@PreviewTest
@Aspetti
@Composable
fun LeProposteNellaRiga() = Foglio {
    Column {
        NellaCasa("${Ritiro.scritto(Adesso)} · Ricordamelo", "16:30")
        NellaCasa("${Contratto.scritto(Adesso)} · Ricordamelo", "14:00")
        NellaCasa("Bruni, via Mazzini 12 · Portami")
        NellaCasa("Riunione straordinaria di condominio, piazza San Giovanni in Laterano 114, Roma · Portami")
        NellaCasa("Bruni passa alle 17:00 · Sposta", "17:00")
        NellaCasa("Non si fa più: Bruni alle 16:00 · Togli il promemoria")
    }
}

@PreviewTest
@Aspetti
@Composable
fun GliImpegniNelFilo() = Foglio {
    @Composable
    fun riga(r: RigaImpegno, perso: String? = null, esatte: Boolean = true) = MessaggioDelFilo(rigaDelFilo(r, Adesso, null, null, null, esatte, perso), alSeguito = {})
    val messo = Ritiro.copy(suona = il("2026-12-28T16:00"))
    Column {
        riga(Ritiro)
        riga(Contratto)
        riga(messo)
        riga(messo, esatte = false)
        riga(messo.copy(nuovo = il("2026-12-28T17:00")))
        riga(messo.copy(saltato = true))
        riga(messo.copy(suonato = 1))
        riga(messo.copy(suonato = 1), perso = "Il telefono era spento")
        MessaggioDelFilo(CosaNelFilo.Azione("Quando ti avviso? Ritiro alle 16:30", seguiti = listOf("All'ora", "10 minuti prima", "30 minuti prima", "Un'ora prima", "La sera prima, alle 20:00").map { Seguito(it, "", "") }, daScegliere = true), alSeguito = {})
        MessaggioDelFilo(CosaNelFilo.Azione("Per risponderti devo leggere il calendario", seguiti = listOf(Seguito("Consenti", "", ""))), alSeguito = {})
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun MenuDellaProposta() {
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        val ambiente = LocalAmbiente.current
        NellaCasa("${Contratto.scritto(Adesso)} · Ricordamelo", "14:00")
        remember {
            ambiente.apri(
                Menu(
                    Contratto.scritto(Adesso), "Galli: giovedì dopo pranzo passo da lei per il contratto (oggi alle 9:12)", listOf("Alle 15:00", "Cambia ora", "Apri il messaggio").map { VoceDiMenu(it) {} },
                    CosaTrascinabile("Galli", Allegato.Testo("Galli")), listOf(VoceDiMenu("Non dirmelo più") {}),
                ),
                Rect(0f, 0f, 1000f, 200f),
            )
        }
    }
}

/** Il colore dei promemoria a due fusi: tutte e due le ore, e la riga del filo per intero. */
@PreviewTest
@Aspetti
@Composable
fun AltroFuso() = Foglio { NellaCasa("${Call.scritto(Adesso)} · Ricordamelo", "16:00") }
