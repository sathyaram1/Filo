package red.filo.app.comune.componenti

import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.modifiers.TextAutoSizeLayoutScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import red.filo.app.comune.contratti.Menu

/**
 * Un'icona col nome scritto sotto, che tagliato si legge intero con la pressione lunga. Finché l'immagine non è pronta tiene
 * il posto l'iniziale, e niente si sposta.
 */
@Composable
fun IconaColNome(nome: String, icona: Painter?, modifier: Modifier = Modifier, menu: Menu? = null, alTocco: () -> Unit) {
    var tagliato by remember(nome) { mutableStateOf(false) }
    Column(
        modifier.clip(RoundedCornerShape(Tema.raggio)).premibile(if (tagliato) menu.colTestoIntero(nome) else menu, alTocco).widthIn(min = 72.dp).padding(horizontal = 4.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(52.dp), contentAlignment = Alignment.Center) {
            if (icona != null) {
                Image(icona, contentDescription = null, Modifier.fillMaxSize())
            } else {
                Box(Modifier.fillMaxSize().border(1.dp, Tema.bordo, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                    BasicText(nome.trim().take(1).uppercase(), Modifier.clearAndSetSemantics {}, style = Tema.testo.copy(color = Tema.coloreTenue, fontSize = 22.sp))
                }
            }
        }
        BasicText(
            nome,
            style = Tema.testo.copy(fontSize = 13.sp, lineHeight = 1.23.em, textAlign = TextAlign.Center).sulloSfondo(),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            onTextLayout = { tagliato = it.hasVisualOverflow },
            autoSize = ParolaIntera,
        )
    }
}

/** Coi caratteri grandi «Telefono» si spezzava prima dell'ultima «o»: si stringe quanto basta alla parola più lunga, mai sotto la misura normale. */
private object ParolaIntera : TextAutoSize {
    private const val PIENO = 13

    // In pixel, perché da Android 14 i caratteri ingranditi non crescono in proporzione.
    override fun TextAutoSizeLayoutScope.getFontSize(constraints: Constraints, text: AnnotatedString): TextUnit {
        val pieno = PIENO.sp.toPx()
        val larga = performLayout(constraints, text, PIENO.sp).multiParagraph.intrinsics.minIntrinsicWidth
        if (larga <= constraints.maxWidth) return PIENO.sp
        return (pieno * constraints.maxWidth / larga * 0.97f).coerceAtLeast(minOf(PIENO.dp.toPx(), pieno)).toSp()
    }

    override fun equals(other: Any?) = other === this
    override fun hashCode() = 1
}
