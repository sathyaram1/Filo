package red.filo.app.aree.ricerca

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.sp
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** I segni delle righe che non hanno un'icona loro, a tratto come l'aeroplanino della barra. Su una griglia di 24. */
enum class Segno(val disegna: Path.() -> Unit) {
    FILO({
        moveTo(3f, 17f)
        cubicTo(8f, 5f, 12f, 5f, 12f, 12f)
        cubicTo(12f, 19f, 16f, 19f, 21f, 7f)
    }),
    GRIGLIA({
        for (x in listOf(4f, 14f)) for (y in listOf(4f, 14f)) {
            moveTo(x, y); lineTo(x + 6, y); lineTo(x + 6, y + 6); lineTo(x, y + 6); close()
        }
    }),
    MATITA({
        moveTo(4f, 20f); lineTo(5f, 15.5f); lineTo(16f, 4.5f); lineTo(19.5f, 8f); lineTo(8.5f, 19f); close()
        moveTo(13.5f, 7f); lineTo(17f, 10.5f)
    }),
    PERSONA({
        moveTo(16f, 8f)
        cubicTo(16f, 13.3f, 8f, 13.3f, 8f, 8f)
        cubicTo(8f, 2.7f, 16f, 2.7f, 16f, 8f)
        moveTo(4.5f, 20.5f)
        cubicTo(5.5f, 13.5f, 18.5f, 13.5f, 19.5f, 20.5f)
    }),
}

@Composable
fun segno(quale: Segno): Painter {
    val colore = Tema.accento
    return remember(quale, colore) { ATratto(Path().apply(quale.disegna), colore) }
}

/** L'icona di una voce. Finché non è pronta il posto resta vuoto, e il nome non si sposta; una persona senza foto ha l'iniziale. */
@Composable
fun immagine(voce: VoceDiRicerca): Painter {
    val pronta = Icone.immagine(voce.icona)
    if (voce.tipo == TipoDiVoce.FILO) return segno(Segno.FILO)
    if (voce.tipo != TipoDiVoce.PERSONA) return pronta ?: Vuoto
    if (pronta != null) return remember(pronta) { Tonda(pronta) }
    // In un cerchio che non cresce coi caratteri l'iniziale nemmeno.
    val misura = rememberTextMeasurer()
    val stile = Tema.testo.copy(color = Tema.coloreTenue, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
    val fondo = Tema.pieno
    val densita = LocalDensity.current.density
    val lettera = voce.nome.trim().firstOrNull { it.isLetterOrDigit() }?.uppercase().orEmpty()
    return remember(lettera, stile, fondo, densita) { Iniziale(misura.measure(lettera, stile, density = Density(densita, 1f)), fondo) }
}

private object Vuoto : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() {}
}

private class ATratto(private val forma: Path, private val colore: Color) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() = scale(size.width / 32f, Offset.Zero) {
        translateDi4 { drawPath(forma, colore, style = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
    }

    /** Un segno di 24 in un posto di 32: un'icona piena accanto non deve sembrare più piccola. */
    private fun DrawScope.translateDi4(disegna: DrawScope.() -> Unit) {
        drawContext.transform.translate(4f, 4f)
        disegna()
        drawContext.transform.translate(-4f, -4f)
    }
}

private class Tonda(private val foto: Painter) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() = clipPath(Path().apply { addOval(Rect(Offset.Zero, size)) }) { with(foto) { draw(size) } }
}

private class Iniziale(private val lettera: TextLayoutResult, private val fondo: Color) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() {
        drawCircle(fondo)
        drawText(lettera, topLeft = Offset((size.width - lettera.size.width) / 2, (size.height - lettera.size.height) / 2))
    }
}
