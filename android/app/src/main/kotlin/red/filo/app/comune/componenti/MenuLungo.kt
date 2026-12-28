package red.filo.app.comune.componenti

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.vociConChiedi

/** Il menu della pressione lunga. Lo apre `premibile`, e nessun altro: qui c'è solo come si vede. */
@Composable
fun MenuLungo(menu: Menu, chiedi: (CosaTrascinabile) -> Unit, chiudi: () -> Unit, modifier: Modifier = Modifier) {
    val forma = RoundedCornerShape(Tema.raggio)
    Column(
        modifier.widthIn(min = 200.dp, max = 320.dp).width(IntrinsicSize.Max)
            .shadow(8.dp, forma).clip(forma).background(Tema.sfondo).border(1.dp, Tema.bordo, forma)
            .semantics { paneTitle = menu.titolo }
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp),
    ) {
        BasicText(menu.titolo, Modifier.padding(horizontal = Tema.margine, vertical = 4.dp), style = Tema.testoTenue)
        if (menu.spiegazione != null) {
            BasicText(menu.spiegazione, Modifier.padding(horizontal = Tema.margine, vertical = 4.dp), style = Tema.testo.copy(fontSize = Tema.testoTenue.fontSize, lineHeight = Tema.testoTenue.lineHeight))
        }
        menu.vociConChiedi(chiedi).forEach { voce ->
            Box(
                Modifier.fillMaxWidth().premibile { chiudi(); voce.alTocco() }.heightIn(min = Tema.polpastrello).padding(horizontal = Tema.margine, vertical = 8.dp),
                contentAlignment = Alignment.CenterStart,
            ) { BasicText(voce.testo, style = Tema.testo) }
        }
    }
}
