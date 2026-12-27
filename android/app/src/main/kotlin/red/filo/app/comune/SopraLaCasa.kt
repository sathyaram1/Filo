package red.filo.app.comune

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitVerticalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.verticalDrag
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.input.pointer.util.addPointerInputChange
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.Tema

/** A che punto della discesa è ciò che scende davanti alla casa, da 0 a 1. [viva]: lo muove il dito, o si sta posando. */
@Stable
internal class Discesa(private val ambito: CoroutineScope) {
    var quanto by mutableFloatStateOf(0f)
        private set
    var viva by mutableStateOf(false)
        private set
    private var posa: Job? = null

    fun col(dito: Float) {
        posa?.cancel()
        viva = true
        quanto = dito.coerceIn(0f, 1f)
    }

    /** [spinta]: quanto andava veloce il dito, in discese al secondo. */
    fun posa(aperta: Boolean, spinta: Float) {
        posa?.cancel()
        posa = ambito.launch {
            animate(quanto, if (aperta) 1f else 0f, spinta, spring(stiffness = Spring.StiffnessMediumLow)) { dove, _ -> quanto = dove.coerceIn(0f, 1f) }
            viva = false
        }
    }
}

@Composable
internal fun ricordaDiscesa(): Discesa {
    val ambito = rememberCoroutineScope()
    return remember { Discesa(ambito) }
}

/** Il dito in giù dalla casa: [discesa] lo segue, e lasciato a metà si apre o torna su secondo dove è arrivato e come andava. */
@Composable
internal fun Modifier.tiraGiu(discesa: Discesa, attivo: Boolean, alAperta: () -> Unit): Modifier {
    val ambiente = LocalAmbiente.current
    val fuoco = LocalFocusManager.current
    val aperta by rememberUpdatedState(alAperta)
    return pointerInput(discesa, attivo) {
        if (!attivo) return@pointerInput
        awaitEachGesture {
            val giu = awaitFirstDown(requireUnconsumed = false)
            if (ambiente.scrive) return@awaitEachGesture
            val alto = (ambiente.barra?.top ?: size.height.toFloat()).coerceAtLeast(1f)
            var strada = discesa.quanto * alto
            var si = false
            val velocita = VelocityTracker()
            try {
                val preso = if (discesa.viva) {
                    // Il dito ferma ciò che stava tornando su, e lo riprende da lì.
                    giu.consume()
                    discesa.col(strada / alto)
                    giu
                } else {
                    awaitVerticalTouchSlopOrCancellation(giu.id) { cambio, oltre -> if (oltre > 0) { cambio.consume(); strada += oltre } } ?: return@awaitEachGesture
                }
                fuoco.clearFocus()
                discesa.col(strada / alto)
                val finito = verticalDrag(preso.id) {
                    velocita.addPointerInputChange(it)
                    strada += it.positionChange().y
                    it.consume()
                    discesa.col(strada / alto)
                }
                // Fermo sotto il dito non arriva niente: che si sia fermato lo dice solo quando si stacca.
                currentEvent.changes.find { it.id == preso.id }?.let(velocita::addPointerInputChange)
                val spinta = velocita.calculateVelocity().y
                val lancio = LANCIO.toPx()
                si = finito && (spinta > lancio || spinta > -lancio && discesa.quanto > ABBASTANZA)
            } finally {
                if (discesa.viva) discesa.posa(si, velocita.calculateVelocity().y / alto)
                if (si) aperta()
            }
        }
    }
}

/** Ciò che sta davanti alla casa, dal bordo alto fino alla barra. Mentre si scrive si fa da parte e tiene il suo punto. */
@Composable
internal fun Strato(titolo: String, aperto: Boolean, discesa: Discesa, indietro: () -> Unit, contenuto: @Composable () -> Unit) {
    val ambiente = LocalAmbiente.current
    val sfondo = Tema.sfondo
    val conBarra = ambiente.barra != null
    fun quanto() = if (aperto && !discesa.viva) 1f else discesa.quanto
    // Qui e non solo nella finestra: un «indietro» della casa che sta sotto passerebbe avanti.
    BackHandler(enabled = aperto && !ambiente.scrive, onBack = indietro)
    Box(
        Modifier
            .layout { cosa, spazio ->
                val alto = ambiente.barra?.top?.roundToInt()?.coerceIn(0, spazio.maxHeight) ?: spazio.maxHeight
                val posata = cosa.measure(Constraints.fixed(spazio.maxWidth, alto))
                layout(spazio.maxWidth, alto) { if (!ambiente.scrive) posata.place(0, 0) }
            }
            .clipToBounds()
            .drawBehind { drawRect(sfondo, alpha = quanto()) }
            // Un tocco qui non arriva alla casa che c'è dietro, né col dito né con la lettura dello schermo.
            .pointerInput(Unit) {}
            .semantics { isTraversalGroup = true; paneTitle = titolo },
    ) {
        val bordi = WindowInsetsSides.Top + WindowInsetsSides.Horizontal
        Box(
            Modifier.graphicsLayer { translationY = -(1f - quanto()) * size.height }
                .windowInsetsPadding(WindowInsets.safeDrawing.only(if (conBarra) bordi else bordi + WindowInsetsSides.Bottom)),
        ) { contenuto() }
    }
}

/** Quanta strada basta perché, lasciata lì, continui da sé. */
private const val ABBASTANZA = 0.25f
private val LANCIO = 500.dp
