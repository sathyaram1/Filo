package red.filo.app.aree.browser

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import red.filo.app.comune.archivio.PaginaBreve
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.inTesta

/** Le pagine viste in un giorno: è ciò che apre «14 pagine, fra cui…» nel filo. */
@Composable
internal fun SchermataGiorno(pezzi: Browser.Pezzi, giorno: String) {
    val pagine = pezzi.pagine
    val righe by remember(giorno) { pagine.ricordo.delGiorno(giorno) }.collectAsState(null)
    val tolte = remember { mutableStateMapOf<Long, Pair<PaginaBreve, Ricordo.Tolta>>() }
    fun togli(p: PaginaBreve) { pagine.ambito.launch { pagine.ricordo.togli(p.id)?.let { tolte[p.id] = p to it } } }
    ElencoDelGiorno(
        giorno, righe ?: return, tolte.mapValues { it.value.first },
        menu = { p -> pezzi.mosse.menuDi(p.id, p.titolo, p.indirizzo, delicata = p.delicata) { togli(p) } },
        rimetti = { id -> tolte.remove(id)?.let { pagine.ricordo.rimetti(it.second) } },
    ) { pagine.servizi.navigazione.apri(Browser.PAGINA, "${it.id}") }
}

/** Dalla più nuova. Una tolta lascia la sua traccia dov'era, con la strada per tornare. */
@Composable
internal fun ElencoDelGiorno(giorno: String, righe: List<PaginaBreve>, tolte: Map<Long, PaginaBreve>, menu: (PaginaBreve) -> Menu, rimetti: (Long) -> Unit, apri: (PaginaBreve) -> Unit) {
    val tutte = (righe.filter { it.id !in tolte } + tolte.values).sortedByDescending { it.quando }
    Column(Modifier.fillMaxSize()) {
        val quante = when (righe.size) { 0 -> "nessuna pagina"; 1 -> "1 pagina"; else -> "${righe.size} pagine" }
        MessaggioDelFilo(CosaNelFilo.Nota("${runCatching { LocalDate.parse(giorno).inTesta() }.getOrDefault(giorno)} · $quante"))
        LazyColumn(Modifier.weight(1f)) {
            items(tutte, key = { it.id }) { p ->
                if (p.id in tolte) MessaggioDelFilo(CosaNelFilo.Azione("Tolta", Disfa("", "")), annulla = "Rimetti", alAnnulla = { rimetti(p.id) })
                else RigaDiTesto(p.titolo, sotto = "${ora(p.quando)} · ${p.sito}", menu = menu(p)) { apri(p) }
            }
        }
    }
}

private fun ora(quando: Long) = Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault()).format(ORA)

private val ORA = DateTimeFormatter.ofPattern("H:mm")
