package red.filo.app.aree.filo

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import java.time.ZoneId
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Tratto
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.ServiziFinti

private val Oggi = LocalDate.of(2026, 12, 22)
private fun alle(ore: Int, minuti: Int, giorniFa: Long = 0) = Oggi.minusDays(giorniFa).atTime(ore, minuti).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

private val Notifiche = CosaNelFilo.Gruppo("64 notifiche, fra cui WhatsApp e Scuola", 64, listOf("Scuola: riunione giovedì alle 17", "WhatsApp, Calcetto: chi c'è domani?", "Posta: la ricevuta del corso", "Meteo: pioggia dalle 15"))

private val Giornata = listOf(
    Evento(1, alle(20, 5, 1), Notifiche),
    Evento(2, alle(18, 10, 1), CosaNelFilo.Domanda("sposta la sveglia alle 7 e mezza")),
    Evento(3, alle(18, 10, 1), CosaNelFilo.Azione("Sveglia spostata alle 7:30", Disfa("accendi_luce", "1"))),
    Evento(4, alle(7, 2), CosaNelFilo.Nota("Il telefono mi ha chiuso dalle 3:10 alle 7:00")),
    Evento(5, alle(9, 40), CosaNelFilo.Domanda("Quanto devo in tutto?", listOf(Allegato.File("content://1", "bolletta-di-prova.pdf", "application/pdf")))),
    Evento(6, alle(9, 40), CosaNelFilo.Risposta("Sono **42 euro**, da pagare entro venerdì. Dentro ci sono 30 euro di {{quota fissa|La parte che si paga anche senza consumare}}.", finita = true)),
    Evento(7, alle(10, 15), CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "1"), annullata = true)),
    Evento(8, alle(12, 30), CosaNelFilo.Domanda("ricordami di chiamare il geometra")),
)

private val Farmaci = listOf(
    Evento(1, alle(14, 2), CosaNelFilo.Domanda("interazioni fra questi due farmaci")),
    Evento(
        2, alle(14, 2),
        CosaNelFilo.Risposta(
            "Sì, ce n'è **una da tenere d'occhio**: insieme possono dare più sonno del solito.\n\n" +
                "| Farmaco | Per cosa | Insieme all'altro |\n|---|---|---|\n| Primo inventato | allergia | dà più sonno nelle prime ore |\n| Secondo inventato | ansia | l'effetto dura più a lungo |\n\n" +
                "Cosa conviene fare:\n- non guidare nelle prime ore\n- evitare l'alcol\n- dirlo al medico se il sonno non passa\n\n```\nprimo: ore 8\nsecondo: ore 22\n```\nI dettagli sono [nel foglio illustrativo](https://esempio.it).",
            finita = true,
        ),
    ),
)

/** Gli stessi pezzi della schermata, senza la lista che carica da sé: chi disegna l'immagine non aspetta nessuno. */
@Composable
private fun Pagina(eventi: List<Evento>, tolte: Map<Long, Tolta> = emptyMap(), aperto: Long? = null, sotto: @Composable () -> Unit = {}) {
    val contesto = LocalContext.current
    val stato = remember { StatoDelFilo(ServiziFinti(contesto)) }
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), Arrangement.Bottom) {
                voci(Tratto(eventi, dallInizio = true, finoAllaFine = true), tolte).forEach {
                    VoceDelFilo(it, Oggi, stato, listOf(AzioneFinta()), ErroreModello.RETE.takeIf { _ -> it.id == 8L }, arrivo = it.id == aperto)
                }
            }
            sotto()
            Barra(bozza, {}, Modifier.padding(16.dp))
        }
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun GiornataMista() = Pagina(Giornata, mapOf(4L to Tolta(listOf(Giornata[3])))) { RigaConComando(null, "Torna ad adesso") {} }

@PreviewTest
@AspettiInteri
@Composable
fun RispostaLungaConTabella() = Pagina(Farmaci)

@PreviewTest
@AspettiInteri
@Composable
fun GruppoChiusoEAperto() = Pagina(listOf(Evento(1, alle(20, 0, 9), Notifiche), Evento(2, alle(20, 0), Notifiche)), aperto = 2)

@PreviewTest
@AspettiInteri
@Composable
fun FiloVuoto() {
    val contesto = LocalContext.current
    val bozza = remember { Bozza() }
    val servizi = remember { ServiziFinti(contesto) }
    val stato = remember { StatoDelFilo(servizi) }
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.weight(1f)) { SchermataDelFilo(servizi, stato, null) }
            Barra(bozza, {}, Modifier.padding(16.dp))
        }
    }
}
