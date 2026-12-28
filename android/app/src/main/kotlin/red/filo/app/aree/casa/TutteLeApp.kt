package red.filo.app.aree.casa

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.ColorPainter
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.text.Collator
import java.text.Normalizer
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Scorciatoia

/** In ordine come in un dizionario italiano. [lettere]: ognuna con la posizione della sua prima app; chi non comincia per lettera sta in fondo, sotto «#». */
class Elenco(val app: List<AppInstallata>, val lettere: List<Pair<Char, Int>>)

fun inOrdine(app: List<AppInstallata>): Elenco {
    // Accenti e maiuscole non contano. Il confronto si prepara una volta per nome: su 200 app è la parte lenta.
    val dizionario = Collator.getInstance(Locale.ITALIAN).apply { strength = Collator.PRIMARY }
    val righe = app.map { Triple(it, lettera(it.nome), dizionario.getCollationKey(it.nome)) }
        .sortedWith(compareBy<Triple<AppInstallata, Char, java.text.CollationKey>> { it.second == ALTRO }.thenBy { it.third }.thenBy { it.first.lavoro })
    val lettere = righe.mapIndexed { i, riga -> riga.second to i }.distinctBy { it.first }
    return Elenco(righe.map { it.first }, lettere)
}

private const val ALTRO = '#'

private fun lettera(nome: String): Char =
    Normalizer.normalize(nome.trim().take(1), Normalizer.Form.NFD).firstOrNull()?.uppercaseChar()?.takeIf { it in 'A'..'Z' } ?: ALTRO

/** L'elenco, con le lettere a lato. [menu]: quello di ogni app, con le sue scorciatoie quando sono arrivate. */
@Composable
fun TutteLeApp(elenco: Elenco, lista: LazyListState, menu: (AppInstallata, List<Scorciatoia>) -> Menu, scorciatoie: suspend (AppInstallata) -> List<Scorciatoia>, alTocco: (AppInstallata) -> Unit) {
    // La lista tiene ferma la prima riga che si vede: in cima, un'app nuova che viene prima resterebbe nascosta lì sopra.
    DisposableEffect(elenco) {
        if (lista.firstVisibleItemIndex == 0 && lista.firstVisibleItemScrollOffset == 0) lista.requestScrollToItem(0)
        onDispose {}
    }
    Row(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.weight(1f).fillMaxHeight(), lista) {
            items(elenco.app, key = { it.chiave }) { app ->
                var sue by remember { mutableStateOf(emptyList<Scorciatoia>()) }
                // Chi scorre di fretta passa davanti a decine di app: si chiede solo di quelle su cui si ferma.
                LaunchedEffect(app) { delay(150); sue = scorciatoie(app) }
                RigaDiTesto(app.nome, sotto = if (app.lavoro) "lavoro" else null, icona = Icone.immagine(app.icona, app.spenta) ?: ColorPainter(Color.Transparent), menu = menu(app, sue)) { alTocco(app) }
            }
        }
        Lettere(elenco.lettere, lista)
    }
}

/** Si toccano o si scorrono, e l'elenco segue. */
@Composable
private fun Lettere(lettere: List<Pair<Char, Int>>, lista: LazyListState) {
    val ambito = rememberCoroutineScope()
    val vibra = LocalHapticFeedback.current
    val adesso by rememberUpdatedState(lettere)
    var scelta by remember { mutableStateOf<Char?>(null) }
    fun vai(a: Pair<Char, Int>) {
        if (scelta == a.first) return
        scelta = a.first
        vibra.performHapticFeedback(HapticFeedbackType.SegmentTick)
        ambito.launch { lista.scrollToItem(a.second) }
    }
    Column(
        // Il bordo è anche dove Android ascolta l'«indietro»: qui sopra il dito sta scorrendo le lettere.
        Modifier.width(Tema.polpastrello).fillMaxHeight().systemGestureExclusion().pointerInput(Unit) {
            awaitEachGesture {
                val giu = awaitFirstDown()
                try {
                    var y = giu.position.y
                    giu.consume()
                    while (true) {
                        if (adesso.isNotEmpty()) vai(adesso[(y / size.height * adesso.size).toInt().coerceIn(adesso.indices)])
                        val dito = awaitPointerEvent().changes.find { it.id == giu.id } ?: break
                        dito.consume()
                        if (!dito.pressed) break
                        y = dito.position.y
                    }
                } finally {
                    scelta = null
                }
            }
        },
        verticalArrangement = Arrangement.SpaceEvenly,
    ) {
        // In dp e non in sp: ventisette lettere ingrandite non starebbero nello schermo, e quella sotto il dito si allarga da sé.
        val misura = with(LocalDensity.current) { 13.dp.toSp() }
        lettere.forEach { voce ->
            val (lettera) = voce
            Box(
                Modifier.fillMaxWidth().weight(1f).semantics { contentDescription = if (lettera == ALTRO) "Altri nomi" else "Lettera $lettera"; onClick { vai(voce); scelta = null; true } }
                    .graphicsLayer {
                        val grande = if (scelta == lettera) 2.6f else 1f
                        transformOrigin = TransformOrigin(1.4f, 0.5f)
                        scaleX = grande
                        scaleY = grande
                    },
                contentAlignment = Alignment.Center,
            ) { BasicText("$lettera", style = Tema.testo.copy(color = if (scelta == lettera) Tema.accento else Tema.coloreTenue, fontSize = misura, lineHeight = misura)) }
        }
    }
}
