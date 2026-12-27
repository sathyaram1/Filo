package red.filo.app.comune.componenti

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp

/** Un testo di Filo è fatto di questi: le frasi vanno a capo, codice e tabelle scorrono di lato dentro di sé. */
internal sealed interface Blocco {
    data class Frasi(val testo: String) : Blocco
    data class Codice(val testo: String) : Blocco

    /** Le celle portano ancora i segni: dentro ci può stare un link o una parola spiegata. */
    data class Tabella(val testata: List<String>, val righe: List<List<String>>) : Blocco
}

/** [cresce]: sta ancora arrivando, e una tabella appena cominciata si legge già come tale invece di mostrare le stanghette. */
internal fun blocchi(testo: String, cresce: Boolean = false): List<Blocco> {
    val righe = testo.lines()
    val trovati = mutableListOf<Blocco>()
    val frasi = mutableListOf<String>()
    fun chiudi() {
        if (frasi.isNotEmpty()) trovati += Blocco.Frasi(frasi.joinToString("\n"))
        frasi.clear()
    }
    var i = 0
    while (i < righe.size) {
        val riga = righe[i]
        val suUnaRiga = CODICE_SU_UNA_RIGA.matchEntire(riga)
        if (suUnaRiga != null) {
            chiudi()
            trovati += Blocco.Codice(suUnaRiga.groupValues[1])
            i++
        } else if (riga.trimStart().startsWith(RECINTO) && !APERTO_E_CHIUSO.containsMatchIn(riga)) {
            val fine = (i + 1 until righe.size).firstOrNull { righe[it].trimStart().startsWith(RECINTO) } ?: righe.size
            chiudi()
            trovati += Blocco.Codice(righe.subList(i + 1, fine).joinToString("\n"))
            i = fine + 1
        } else if (cominciaUnaTabella(righe, i, cresce)) {
            val fine = (i + 2 until righe.size).firstOrNull { '|' !in righe[it] } ?: righe.size
            chiudi()
            trovati += Blocco.Tabella(celle(riga), if (i + 2 < fine) righe.subList(i + 2, fine).map(::celle) else emptyList())
            i = fine
        } else {
            frasi += riga
            i++
        }
    }
    chiudi()
    if (trovati.size == 1) return trovati
    // Fra un blocco e l'altro lo spazio lo mette chi disegna: gli a capo del modello ne aggiungerebbero altro.
    return trovati.mapNotNull { if (it is Blocco.Frasi) it.testo.trim('\n', '\r').takeIf(String::isNotBlank)?.let(Blocco::Frasi) else it }
}

private fun cominciaUnaTabella(righe: List<String>, i: Int, cresce: Boolean): Boolean {
    if ('|' !in righe[i]) return false
    val sotto = righe.getOrNull(i + 1)
    if (sotto != null && '|' in sotto && celle(sotto).all { it.matches(TRATTINI) }) return true
    return cresce && i + 2 >= righe.size && righe[i].trimStart().startsWith("|") && sotto.orEmpty().all { it in "|:- " }
}

/** Una stanghetta dentro il codice, dentro una spiegazione o dopo una barra rovescia è testo della cella. */
private fun celle(riga: String): List<String> {
    val dentro = riga.trim().removePrefix("|")
    val celle = mutableListOf(StringBuilder())
    var codice = false
    var graffe = 0
    var i = 0
    while (i < dentro.length) {
        val c = dentro[i]
        when {
            c == '\\' && dentro.getOrNull(i + 1) == '|' -> { celle.last().append('|'); i++ }
            c == '`' && (codice || dentro.indexOf('`', i + 1) > 0) -> { codice = !codice; celle.last().append(c) }
            !codice && dentro.startsWith("{{", i) -> { graffe++; celle.last().append("{{"); i++ }
            !codice && graffe > 0 && dentro.startsWith("}}", i) -> { graffe--; celle.last().append("}}"); i++ }
            c == '|' && !codice && graffe == 0 -> celle += StringBuilder()
            else -> celle.last().append(c)
        }
        i++
    }
    if (celle.size > 1 && celle.last().isBlank()) celle.removeAt(celle.lastIndex)
    return celle.map { it.trim().toString() }
}

/** Ciò che si dà a un'altra app: niente segni, ogni riga di tabella si legge da sola, i link tengono l'indirizzo. */
fun testoDaCopiare(testo: String): String = blocchi(testo).joinToString("\n") {
    when (it) {
        is Blocco.Frasi -> leggi(it.testo).coiLink()
        is Blocco.Codice -> it.testo
        is Blocco.Tabella -> it.daCopiare()
    }
}

internal fun Blocco.Tabella.daCopiare(): String {
    val nomi = testata.map { leggi(it).testo }
    if (righe.isEmpty()) return nomi.joinToString(", ")
    return righe.joinToString("\n") { riga ->
        riga.mapIndexedNotNull { i, cella ->
            val nome = nomi.getOrNull(i).orEmpty()
            leggi(cella).coiLink().takeIf { it.isNotBlank() }?.let { if (nome.isBlank()) it else "$nome: $it" }
        }.joinToString(", ")
    }
}

private fun Letto.coiLink(): String = StringBuilder(testo).apply {
    for (link in tocchi.filterIsInstance<Tocco.Link>().sortedByDescending { it.a }) {
        val indirizzo = link.indirizzo.removePrefix("mailto:")
        if (testo.substring(link.da, link.a) != indirizzo) insert(link.a, " ($indirizzo)")
    }
}.toString()

@Composable
internal fun BloccoDiCodice(testo: String, stile: TextStyle, modifier: Modifier = Modifier) {
    val scorre = rememberScrollState()
    val forma = RoundedCornerShape(Tema.raggio)
    Box(modifier.fillMaxWidth().clip(forma).border(1.dp, Tema.bordo, forma).continuaDiLato(scorre).horizontalScroll(scorre).padding(12.dp)) {
        BasicText(testo, style = stile.copy(fontFamily = FontFamily.Monospace, fontSize = Tema.testoTenue.fontSize, lineHeight = Tema.testoTenue.lineHeight), softWrap = false)
    }
}

/** Le colonne larghe quanto serve, ma mai tanto da non vedere che ce n'è un'altra. */
@Composable
internal fun BloccoTabella(tabella: Blocco.Tabella, stile: TextStyle, modifier: Modifier = Modifier, menuDi: MenuDiUnPezzo? = null) {
    val scorre = rememberScrollState()
    val righe = listOf(tabella.testata) + tabella.righe
    val colonne = righe.maxOf { it.size }
    val bordo = Tema.bordo
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val piuLarga = with(LocalDensity.current) { minOf((stile.fontSize * 13).roundToPx(), constraints.maxWidth * 3 / 4) }
        Layout(
            {
                righe.forEachIndexed { r, riga ->
                    repeat(colonne) { c ->
                        Box(
                            Modifier.drawBehind { drawLine(bordo, Offset(0f, size.height), Offset(size.width, size.height), 1.dp.toPx()) }
                                .padding(top = 8.dp, bottom = 8.dp, end = 16.dp),
                        ) { FrasiDiFilo(riga.getOrElse(c) { "" }, stile = if (r == 0) stile.copy(fontWeight = FontWeight.SemiBold) else stile, menuDi = menuDi) }
                    }
                }
            },
            Modifier.continuaDiLato(scorre).horizontalScroll(scorre),
        ) { celle, _ ->
            val larghe = List(colonne) { c -> righe.indices.maxOf { r -> celle[r * colonne + c].maxIntrinsicWidth(Constraints.Infinity) }.coerceAtMost(piuLarga) }
            val alte = List(righe.size) { r -> (0 until colonne).maxOf { c -> celle[r * colonne + c].minIntrinsicHeight(larghe[c]) } }
            val posate = celle.mapIndexed { i, cella -> cella.measure(Constraints.fixed(larghe[i % colonne], alte[i / colonne])) }
            layout(larghe.sum(), alte.sum()) {
                var y = 0
                for (r in righe.indices) {
                    var x = 0
                    for (c in 0 until colonne) {
                        posate[r * colonne + c].placeRelative(x, y)
                        x += larghe[c]
                    }
                    y += alte[r]
                }
            }
        }
    }
}

/** Dove c'è altro il bordo sfuma: senza, una colonna fuori dallo schermo è una colonna che non c'è. */
@Composable
private fun Modifier.continuaDiLato(scorre: ScrollState): Modifier {
    val sfondo = Tema.sfondo
    return drawWithContent {
        drawContent()
        val largo = 32.dp.toPx()
        fun sfuma(x: Float, colori: List<Color>) = drawRect(Brush.horizontalGradient(colori, x, x + largo), Offset(x, 0f), Size(largo, size.height))
        if (scorre.canScrollForward) sfuma(size.width - largo, listOf(sfondo.copy(alpha = 0f), sfondo))
        if (scorre.canScrollBackward) sfuma(0f, listOf(sfondo, sfondo.copy(alpha = 0f)))
    }
}

private const val RECINTO = "```"

// Aperto e chiuso sulla stessa riga non comincia niente: preso per un'apertura, sparirebbe lui e il testo dopo diventerebbe codice.
private val APERTO_E_CHIUSO = Regex("""^\s*```[^`]+```""")
private val CODICE_SU_UNA_RIGA = Regex("""\s*```\s*([^`]*[^`\s])\s*```\s*""")
private val TRATTINI = Regex(":?-+:?")
