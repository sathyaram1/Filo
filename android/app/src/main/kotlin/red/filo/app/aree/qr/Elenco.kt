package red.filo.app.aree.qr

import android.content.Context
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaCodice
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.archivio.RigaCodice.Fatto
import red.filo.app.comune.archivio.RigaGiornoQr
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/** I codici di un giorno, o gli ultimi se [giorno] è nullo. */
@Composable
internal fun ElencoDeiCodici(servizi: Servizi, giorno: String?) {
    val righe by remember(giorno) {
        servizi.archivio.codici().run { if (giorno == null) ultimi(ULTIMI) else delGiorno(giorno).map { it.reversed() } }
    }.collectAsState(null)
    righe?.let { Elenco(servizi, giorno, it) }
}

/** Dal più nuovo. */
@Composable
internal fun Elenco(servizi: Servizi, giorno: String?, righe: List<RigaCodice>, mosse: Mosse = Qr.di(servizi).mosse) {
    val codici = remember(servizi) { Qr.di(servizi).codici }
    val ambito = rememberCoroutineScope()
    val tolti = remember { mutableStateMapOf<Long, RigaCodice>() }
    // Chi è stato tolto lascia la sua traccia dov'era, con la strada per tornare.
    val tutte = (righe + tolti.values.filter { t -> righe.none { it.id == t.id } }).sortedWith(compareByDescending<RigaCodice> { it.quando }.thenByDescending { it.id })
    Column(Modifier.fillMaxSize()) {
        val quanti = when (righe.size) { 0 -> "Nessun codice letto"; 1 -> "1 codice letto"; else -> "${righe.size} codici letti" }
        MessaggioDelFilo(CosaNelFilo.Nota(if (giorno == null) "Ultimi codici letti" else "${giornoInParole(giorno)} · $quanti"))
        LazyColumn(Modifier.weight(1f)) {
            items(tutte, key = { it.id }) { riga ->
                if (riga.id in tolti) {
                    MessaggioDelFilo(CosaNelFilo.Azione("Tolto", Disfa("", "")), alAnnulla = { tolti.remove(riga.id)?.let { ambito.launch { codici.rimetti(it) } } })
                    return@items
                }
                val mossa = remember(riga.testo) { mosse.di(riga.testo) }
                RigaDiTesto(
                    mossa.frase, sotto = riga.inBreve(conIlGiorno = giorno == null), evidenza = mossa.evidenza, righe = 3,
                    menu = Menu(mossa.frase, mossa.intero, codici.vociDi(mossa) + VoceDiMenu("Togli dal filo") { tolti[riga.id] = riga; ambito.launch { codici.togli(riga) } }, mossa.cosa),
                ) { servizi.ambito.launch { codici.rifai(riga, mossa) } }
            }
        }
    }
}

/** Le accensioni della fotocamera, un giorno per riga. Il tocco apre i codici letti quel giorno. */
@Composable
internal fun ElencoDellaMisura(servizi: Servizi) {
    val giorni by remember { servizi.archivio.codici().giorni().map { tutti -> tutti.filter { it.accensioni > 0 } } }.collectAsState(null)
    giorni?.let { Misura(servizi, it) }
}

@Composable
internal fun Misura(servizi: Servizi, giorni: List<RigaGiornoQr>) = Column(Modifier.fillMaxSize()) {
    MessaggioDelFilo(CosaNelFilo.Nota(if (giorni.isEmpty()) "La fotocamera non si è mai accesa" else "Quanto è rimasta accesa la fotocamera"))
    LazyColumn(Modifier.weight(1f)) {
        items(giorni, key = { it.giorno }) { g ->
            RigaDiTesto(giornoInParole(g.giorno), sotto = g.inParole(quantaBatteria(servizi.contesto, g.millis)), menu = Menu(giornoInParole(g.giorno), g.inParole(quantaBatteria(servizi.contesto, g.millis)))) {
                servizi.navigazione.apri(Qr.ELENCO, g.giorno)
            }
        }
    }
}

internal fun misuraDi(contesto: Context, oggi: RigaGiornoQr?): String = (oggi ?: RigaGiornoQr("")).let { it.inParole(quantaBatteria(contesto, it.millis)) }

/** [percento]: nullo se il telefono non dice quanto è grande la batteria, e allora si vede un trattino. */
internal fun RigaGiornoQr.inParole(percento: Double?): String {
    if (accensioni == 0) return "Mai"
    val volte = if (accensioni == 1) "1 volta" else "$accensioni volte"
    val secondi = (millis / 1000.0).roundToInt().coerceAtLeast(1)
    val batteria = when {
        percento == null -> "–"
        percento < 0.01 -> "meno di 0,01%"
        else -> "circa ${"%.2f".format(Locale.ITALIAN, percento).trimEnd('0').trimEnd(',')}%"
    }
    return "$volte, ${if (conQr == 0) "nessuna" else "$conQr"} con un QR, $secondi s, batteria $batteria"
}

private fun RigaCodice.inBreve(conIlGiorno: Boolean): String {
    val momento = Instant.ofEpochMilli(quando).atZone(ZoneId.systemDefault())
    val quando = if (conIlGiorno) "${giornoInParole(giorno)}, ${momento.format(ORA)}" else momento.format(ORA)
    val fatto = when (fatto) { null -> null; Fatto.APERTO -> "aperto"; Fatto.PREPARATO -> "preparato"; Fatto.COPIATO -> "copiato" }
    val da = when (da) { Da.FOTOCAMERA -> "inquadrato"; Da.SCHERMATA -> "da una schermata"; Da.FOTO -> "da una foto" }
    return listOfNotNull(quando, da, fatto).joinToString(" · ")
}

internal fun giornoInParole(giorno: String, oggi: LocalDate = LocalDate.now()): String {
    val data = runCatching { LocalDate.parse(giorno) }.getOrNull() ?: return giorno
    return when (data) {
        oggi -> "Oggi"
        oggi.minusDays(1) -> "Ieri"
        else -> data.format(DateTimeFormatter.ofPattern(if (data.year == oggi.year) "EEEE d MMMM" else "EEEE d MMMM yyyy", Locale.ITALIAN)).replaceFirstChar { it.uppercase() }
    }
}

private val ORA = DateTimeFormatter.ofPattern("H:mm")
private const val ULTIMI = 100
