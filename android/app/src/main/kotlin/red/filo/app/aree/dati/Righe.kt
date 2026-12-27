package red.filo.app.aree.dati

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.premibile
import red.filo.app.comune.contratti.Menu

/**
 * La riga di testo di queste schermate. `RigaDiTesto` taglia, e qui i numeri lunghi e gli avvisi si leggono interi: va a
 * capo. [comando]: fa qualcosa. [quanto]: un lavoro in corso la riempie da sinistra.
 */
@Composable
internal fun Riga(testo: String, sotto: String? = null, menu: Menu? = null, comando: Boolean = false, quanto: Float? = null, alTocco: (() -> Unit)? = null) {
    val ambiente = LocalAmbiente.current
    val accento = Tema.accento
    var dove by remember { mutableStateOf(Rect.Zero) }
    val tocco = alTocco ?: menu?.let { { ambiente.apri(it, dove) } }
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio))
            .then(if (comando || quanto != null) Modifier.background(accento.copy(alpha = VELO_COMANDO)) else Modifier)
            .drawBehind { if (quanto != null) drawRect(accento.copy(alpha = Tema.VELO_ACCESO), size = Size(size.width * quanto, size.height)) }
            .onGloballyPositioned { dove = it.boundsInRoot() }
            .then(if (tocco != null) Modifier.premibile(menu, tocco) else Modifier.semantics(mergeDescendants = true) {})
            .semantics { if (quanto != null) progressBarRangeInfo = ProgressBarRangeInfo(quanto, 0f..1f) }
            .heightIn(min = Tema.riga)
            .padding(horizontal = Tema.margine, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
    ) {
        BasicText(testo, style = if (comando) Tema.testoComando else Tema.testo)
        if (sotto != null) BasicText(sotto, style = Tema.testoTenue)
    }
}

private const val VELO_COMANDO = 0.08f

/**
 * La forma di tutte e tre: in alto cosa c'è, in basso, vicino al pollice, una sola cosa da fare. L'avanzamento e l'esito
 * prendono il posto di [azione]; [seconda] ha il suo anche quando è vuoto, così niente si sposta.
 */
@Composable
internal fun Pagina(cosa: @Composable () -> Unit, azione: @Composable () -> Unit, seconda: (@Composable () -> Unit)? = null) {
    Column(Modifier.fillMaxSize().padding(horizontal = 8.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) { cosa() }
        Box(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) { azione() }
        Box(Modifier.heightIn(min = Tema.riga)) { seconda?.invoke() }
    }
}

/** Una spiegazione, col tocco o con la pressione lunga. */
internal fun spiega(titolo: String, spiegazione: String) = Menu(titolo, spiegazione)
