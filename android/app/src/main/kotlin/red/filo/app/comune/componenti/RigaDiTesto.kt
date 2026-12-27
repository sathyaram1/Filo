package red.filo.app.comune.componenti

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import red.filo.app.comune.contratti.Menu

/**
 * La riga di testo: un risultato, una voce dell'elenco, la proposta sopra le quattro app, una voce della pagina di Filo.
 * Un testo tagliato si legge intero con la pressione lunga, anche senza un [menu].
 */
@Composable
fun RigaDiTesto(
    testo: String,
    modifier: Modifier = Modifier,
    sotto: String? = null,
    icona: Painter? = null,
    /** A destra: il valore di un'impostazione. */
    valore: String? = null,
    /** Evidenziata: è quella che fa Invio. */
    accesa: Boolean = false,
    menu: Menu? = null,
    /** Se si può mandare via spingendola di lato. */
    alVia: (() -> Unit)? = null,
    alTocco: () -> Unit,
) {
    var nomeTagliato by remember(testo) { mutableStateOf(false) }
    var sottoTagliato by remember(sotto) { mutableStateOf(false) }
    val spinta = if (alVia == null) Modifier else Modifier.siMandaVia(testo, alVia)
    Row(
        modifier.then(spinta).fillMaxWidth().clip(RoundedCornerShape(Tema.raggio))
            .background(if (accesa) Tema.accento.copy(alpha = Tema.VELO_ACCESO) else Color.Transparent)
            .premibile(if (nomeTagliato || sottoTagliato) menu.colTestoIntero(testo, sotto) else menu, alTocco)
            .semantics { if (accesa) selected = true }
            .heightIn(min = Tema.riga)
            .padding(horizontal = Tema.margine, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icona != null) Image(icona, contentDescription = null, Modifier.size(32.dp))
        Column(Modifier.weight(1f)) {
            BasicText(testo, style = Tema.testo, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (sotto != null) BasicText(sotto, style = Tema.testoTenue, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (valore != null) BasicText(valore, style = Tema.testoTenue)
    }
}
