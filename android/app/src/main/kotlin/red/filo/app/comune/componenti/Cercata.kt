package red.filo.app.comune.componenti

import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.trovate

/**
 * Ciò che si cercava nel messaggio a cui ha portato un risultato: in uno lungo sta schermate più giù dell'inizio, ed è lì
 * che si deve arrivare. [luce]: quanto è acceso il velo che la mostra.
 */
@Stable
internal class Cercata(private val parole: List<String>, private val luce: () -> Float) {
    private var pesi: Map<String, Double>? = null
    private var massimo = 0.0

    /** Quale pezzo del messaggio la contiene: di un gruppo, quante righe servono perché si veda. */
    var posto = 0
        private set

    /** Un testo l'ha già mostrata: ripassandoci sopra non si torna lì da soli. */
    var mostrata by mutableStateOf(false)

    val acceso get() = luce()

    private class Riga(val da: Int, val testo: String, val tocchi: List<Tocco>, val ha: List<String>)

    /** Fra tutte le righe vale quella con più parole cercate, e la più rara conta di più: «Scuola» sta anche nel titolo. */
    fun dentro(cosa: CosaNelFilo): Cercata = apply {
        if (pesi != null) return@apply
        val pezzi = pezzi(cosa).map { (testo, tocchi) -> righe(testo, tocchi) }
        pesi = parole.associateWith { parola -> 1.0 / pezzi.sumOf { pezzo -> pezzo.count { parola in it.ha } }.coerceAtLeast(1) }
        val valori = pezzi.map { pezzo -> pezzo.maxOf(::peso) }
        massimo = valori.max()
        posto = valori.indexOf(massimo)
    }

    /** Dove stanno le parole, se la riga migliore è di questo testo. Di ciò che sta dietro un link o una spiegazione vale la parola che si tocca. */
    fun punti(testo: String, tocchi: List<Tocco>): List<IntRange> {
        val riga = righe(testo, tocchi).firstOrNull { massimo > 0 && peso(it) == massimo } ?: return emptyList()
        return trovate(riga.testo, parole).map { it.first + riga.da..it.last + riga.da }
            .ifEmpty { riga.tocchi.filter { trovate(it.dietro, parole).isNotEmpty() }.map { it.da until it.a } }
    }

    private fun peso(riga: Riga) = parole.sumOf { if (it in riga.ha) pesi?.get(it) ?: 0.0 else 0.0 }

    private fun righe(testo: String, tocchi: List<Tocco>): List<Riga> {
        var da = 0
        return testo.split('\n').map { riga ->
            val qui = tocchi.filter { it.da in da until da + riga.length }
            val tutto = if (qui.isEmpty()) riga else riga + qui.joinToString("") { " " + it.dietro }
            Riga(da, riga, qui, parole.filter { trovate(tutto, listOf(it)).isNotEmpty() }).also { da += riga.length + 1 }
        }
    }

    private fun pezzi(cosa: CosaNelFilo): List<Pair<String, List<Tocco>>> = when (cosa) {
        is CosaNelFilo.Domanda -> listOf(cosa.testo to emptyList())
        is CosaNelFilo.Risposta -> blocchi(cosa.testo).flatMap {
            when (it) {
                is Blocco.Frasi -> listOf(it.testo).map(::letto)
                is Blocco.Codice -> listOf(it.testo to emptyList())
                is Blocco.Tabella -> (it.testata + it.righe.flatten()).map(::letto)
            }
        }
        is CosaNelFilo.Azione -> listOf(cosa.testo to emptyList())
        is CosaNelFilo.Gruppo -> (listOf(cosa.titolo) + cosa.righe).map { it to emptyList() }
        is CosaNelFilo.Nota -> listOf(cosa.testo to emptyList())
    }

    private fun letto(testo: String) = leggi(testo).let { it.testo to it.tocchi }
}

private val Tocco.dietro get() = when (this) {
    is Tocco.Link -> indirizzo
    is Tocco.Spiegazione -> testo
}

/** La mette chi porta a un messaggio, attorno a quello solo. */
internal val LocalCercata = compositionLocalOf<Cercata?> { null }

/** Un testo senza segni da leggere, che sa mostrare la parola cercata. */
@Composable
internal fun Scritta(testo: String, modifier: Modifier = Modifier, style: TextStyle, softWrap: Boolean = true) {
    var posato by remember { mutableStateOf<TextLayoutResult?>(null) }
    BasicText(testo, modifier.mostraLaCercata(testo) { posato }, style = style, softWrap = softWrap, onTextLayout = { posato = it })
}

/** Il testo in cui sta la parola cercata si porta da sé sullo schermo, anche dentro una tabella che scorre di lato. */
@Composable
internal fun Modifier.mostraLaCercata(testo: String, tocchi: List<Tocco> = emptyList(), posato: () -> TextLayoutResult?): Modifier {
    val cercata = LocalCercata.current ?: return this
    val punti = remember(cercata, testo) { cercata.punti(testo, tocchi) }.ifEmpty { return this }
    val porta = remember { BringIntoViewRequester() }
    var qui by remember(cercata) { mutableStateOf(false) }
    val attorno = with(LocalDensity.current) { 96.dp.toPx() }
    LaunchedEffect(cercata) {
        if (cercata.mostrata) return@LaunchedEffect
        cercata.mostrata = true
        qui = true
        val parola = snapshotFlow(posato).filterNotNull().first().righe(punti[0]).first()
        porta.bringIntoView(Rect(parola.left - attorno / 4, parola.top - attorno, parola.right + attorno / 4, parola.bottom + attorno))
    }
    val accento = Tema.accento
    return bringIntoViewRequester(porta).drawBehind {
        val velo = cercata.acceso
        if (qui && velo > 0f) punti.forEach { punto -> posato()?.righe(punto)?.forEach { drawRect(accento, it.topLeft, it.size, velo) } }
    }
}
