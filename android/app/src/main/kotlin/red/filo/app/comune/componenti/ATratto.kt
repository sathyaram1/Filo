package red.filo.app.comune.componenti

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.painter.Painter

/** Il segno di una riga che non ha un'icona sua, a tratto come l'aeroplanino della barra. [forma] sta su una griglia di 24. */
internal class ATratto(private val forma: Path, private val colore: Color) : Painter() {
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
