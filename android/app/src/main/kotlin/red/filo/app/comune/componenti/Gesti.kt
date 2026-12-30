package red.filo.app.comune.componenti

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventTimeoutCancellationException
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import kotlin.math.abs
import kotlinx.coroutines.launch
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu

/**
 * I gesti di ogni cosa dell'app, uguali ovunque: tocco, pressione lunga che apre [menu], e tieni premuto e muovi per
 * trascinarla, se il menu dice che cosa è. Da tastiera, Invio e il tasto Menu. Senza [alTocco] toccarla non fa niente, e la
 * lettura dello schermo non la dice un tasto.
 */
@Composable
fun Modifier.premibile(menu: Menu? = null, alTocco: (() -> Unit)?): Modifier {
    val ambiente = LocalAmbiente.current
    val vibra = LocalHapticFeedback.current
    val tocco by rememberUpdatedState(alTocco)
    val menuAdesso by rememberUpdatedState(menu)
    var dove by remember { mutableStateOf(Rect.Zero) }
    var premuto by remember { mutableStateOf(false) }
    var fuoco by remember { mutableStateOf(false) }
    fun apriMenu(): Boolean = menuAdesso?.let { ambiente.apri(it, dove) } != null

    return this
        .onGloballyPositioned { dove = it.boundsInRoot() }
        .onFocusChanged { fuoco = it.isFocused }
        .onKeyEvent {
            when {
                it.type != KeyEventType.KeyUp -> false
                it.key == Key.Enter || it.key == Key.NumPadEnter || it.key == Key.DirectionCenter -> tocco?.let { it(); true } ?: apriMenu()
                it.key == Key.Menu -> apriMenu()
                else -> false
            }
        }
        .focusable()
        .semantics(mergeDescendants = true) {
            if (alTocco != null) {
                role = Role.Button
                onClick { tocco?.invoke(); true }
            }
            if (menu != null) onLongClick(label = "Apri il menu") { apriMenu() }
        }
        .pointerInput(ambiente) {
            awaitEachGesture {
                val giu = awaitFirstDown()
                // Una cosa col suo menu dentro un'altra: la pressione lunga è della più interna.
                if (menuAdesso != null) giu.consume()
                val menuDiPrima = ambiente.menu
                premuto = true
                val breve = try {
                    withTimeout(viewConfiguration.longPressTimeoutMillis) { Result.success(waitForUpOrCancellation()) }
                } catch (_: PointerEventTimeoutCancellationException) {
                    null
                } finally {
                    premuto = false
                }
                if (breve != null) {
                    breve.getOrNull()?.let { it.consume(); tocco?.invoke() }
                    return@awaitEachGesture
                }
                if (!apriMenu()) {
                    // Senza menu una pressione lunga vale come un tocco: meglio che non succeda niente. Ma «Annulla» sta
                    // dentro un messaggio che il suo ce l'ha: se intanto si è aperto quello, il gesto è già finito lì.
                    waitForUpOrCancellation()?.let { su -> if (ambiente.menu === menuDiPrima) { su.consume(); tocco?.invoke() } }
                    return@awaitEachGesture
                }
                vibra.performHapticFeedback(HapticFeedbackType.LongPress)
                portaVia(giu, ambiente, { dove.topLeft }) { menuAdesso?.cosa }
            }
        }
        .background(if (premuto || fuoco) Tema.coloreTesto.copy(alpha = Tema.VELO_PREMUTO) else androidx.compose.ui.graphics.Color.Transparent)
}

/** Dopo una pressione lunga: segue il dito finché si alza, e se si muove porta con sé la [cosa]. [origine]: di chi ascolta. */
internal suspend fun AwaitPointerEventScope.portaVia(giu: PointerInputChange, ambiente: Ambiente, origine: () -> Offset, cosa: () -> CosaTrascinabile?) {
    var strada = Offset.Zero
    var finito = false
    try {
        while (true) {
            val cambio = awaitPointerEvent().changes.find { it.id == giu.id } ?: break
            strada += cambio.positionChange()
            val qui = origine() + cambio.position
            if (ambiente.cosa == null && strada.getDistance() > viewConfiguration.touchSlop) cosa()?.let { ambiente.prendi(it, qui) }
            ambiente.muovi(qui)
            cambio.consume()
            if (cambio.changedToUp() || !cambio.pressed) { finito = true; break }
        }
    } finally {
        ambiente.lascia(finito)
    }
}

/**
 * Spinta di lato col dito, una cosa va via; lasciata prima di un terzo della strada torna al suo posto. [gesto]: come lo
 * chiama la lettura dello schermo.
 */
@Composable
fun Modifier.siMandaVia(chiave: Any?, gesto: String = "Manda via", alVia: () -> Unit): Modifier {
    val ambito = rememberCoroutineScope()
    val spinta = remember(chiave) { Animatable(0f) }
    val via by rememberUpdatedState(alVia)
    return this
        .semantics { customActions = listOf(CustomAccessibilityAction(gesto) { via(); true }) }
        .graphicsLayer {
            translationX = spinta.value
            alpha = 1f - (abs(spinta.value) / size.width.coerceAtLeast(1f)).coerceIn(0f, 1f)
        }
        .pointerInput(chiave) {
            detectHorizontalDragGestures(
                onDragEnd = {
                    ambito.launch {
                        if (abs(spinta.value) > size.width / 3f) {
                            spinta.animateTo(if (spinta.value > 0) size.width.toFloat() else -size.width.toFloat())
                            via()
                        } else {
                            spinta.animateTo(0f)
                        }
                    }
                },
                onDragCancel = { ambito.launch { spinta.animateTo(0f) } },
            ) { cambio, passo ->
                cambio.consume()
                ambito.launch { spinta.snapTo(spinta.value + passo) }
            }
        }
}
