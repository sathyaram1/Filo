package red.filo.app.comune.componenti

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Microfono
import red.filo.app.comune.contratti.attivo

internal const val TI_ASCOLTO = "Ti ascolto"

/** Ciò che la barra fa da sé mentre si parla: vibra all'inizio e alla fine, tiene acceso lo schermo, e «indietro» ferma. */
@Composable
internal fun MentreAscolta(microfono: Microfono, ascolto: Ascolto) {
    val vibra = LocalHapticFeedback.current
    val registra = (ascolto as? Ascolto.InAscolto)?.registra == true
    var registrava by remember { mutableStateOf(registra) }
    LaunchedEffect(registra) {
        if (registra != registrava) vibra.performHapticFeedback(HapticFeedbackType.LongPress)
        registrava = registra
    }
    if (ascolto.attivo) {
        BackHandler { microfono.trattieni() }
        // Chi parla non tocca lo schermo: spento, l'ascolto finirebbe a metà frase.
        val vista = LocalView.current
        DisposableEffect(vista) {
            vista.keepScreenOn = true
            onDispose { vista.keepScreenOn = false }
        }
    }
}

/**
 * Al posto del campo: ciò che si è capito finora, tenue finché è provvisorio. [allaParola]: il tocco su una lettera del testo
 * che sta per partire.
 */
@Composable
internal fun SiSente(microfono: Microfono, ascolto: Ascolto, invito: String, modifier: Modifier, allaParola: (Int) -> Unit) {
    val testo = when (ascolto) {
        is Ascolto.InAscolto -> ascolto.testo
        is Ascolto.Trascrive -> ascolto.testo
        is Ascolto.InAttesa -> ascolto.testo
        else -> ""
    }
    val attesa = ascolto is Ascolto.InAttesa
    val muto = when {
        testo.isNotEmpty() -> null
        ascolto is Ascolto.InAscolto -> if (ascolto.registra) TI_ASCOLTO else invito
        else -> "Trascrivo"
    }
    var disegno by remember { mutableStateOf<TextLayoutResult?>(null) }
    val tocco by rememberUpdatedState { dove: Offset -> if (attesa) allaParola(disegno?.getOffsetForPosition(dove) ?: testo.length) else microfono.tocca() }
    // Molto lungo scorre, e si vede la fine: tagliato, quello che si controlla in due secondi non ci sarebbe.
    val scorre = rememberScrollState()
    LaunchedEffect(testo, scorre.maxValue) { scorre.scrollTo(scorre.maxValue) }
    // Dal carattere, mai da una misura più grande: Android ingrandisce meno le misure già grandi, e l'altezza non terrebbe dietro alle righe.
    val alPiu = with(LocalDensity.current) { Tema.testo.run { fontSize.toDp() * (lineHeight.value / fontSize.value) } * RIGHE } + 32.dp
    Box(
        modifier.fillMaxWidth().heightIn(max = alPiu).verticalScroll(scorre)
            .padding(start = 20.dp, top = 16.dp, bottom = 16.dp, end = 8.dp)
            .pointerInput(Unit) { detectTapGestures(onLongPress = { tocco(it) }) { tocco(it) } }
            .semantics(mergeDescendants = true) {
                liveRegion = LiveRegionMode.Polite
                if (ascolto is Ascolto.InAscolto) stateDescription = TI_ASCOLTO
                onClick(if (attesa) "Correggi" else "Smetti di ascoltare") { if (attesa) allaParola(testo.length) else microfono.tocca(); true }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        if (muto != null) BasicText(muto, style = Tema.testo.copy(color = if (muto == TI_ASCOLTO) Tema.coloreTesto else Tema.coloreTenue), maxLines = 1, overflow = TextOverflow.Ellipsis)
        else BasicText(testo, Modifier.fillMaxWidth(), style = Tema.testo.copy(color = if (attesa) Tema.coloreTesto else Tema.coloreTenue), onTextLayout = { disegno = it })
    }
}

/** Sempre nello stesso posto e della stessa misura: il secondo tocco cade dov'è caduto il primo. */
@Composable
internal fun FacciaDelMicrofono(microfono: Microfono, ascolto: Ascolto, menu: Menu?) {
    val livello = microfono.livello.collectAsState()
    val accento = Tema.accento
    val nome = when (ascolto) {
        is Ascolto.InAscolto -> "Smetti di ascoltare"
        is Ascolto.Trascrive, is Ascolto.InAttesa -> "Non mandare"
        else -> "Parla a Filo"
    }
    val gira = if (ascolto is Ascolto.Trascrive) giro() else null
    Box(
        Modifier.size(Tema.riga).clip(CircleShape).premibile(menu.takeUnless { ascolto.attivo }) { microfono.tocca() }
            .semantics { contentDescription = nome }
            .drawBehind {
                val orlo = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round)
                val raggio = 19.dp.toPx()
                fun arco(da: Float, quanto: Float) =
                    drawArc(accento, da, quanto, useCenter = false, topLeft = center - Offset(raggio, raggio), size = Size(raggio * 2, raggio * 2), style = orlo)
                when (ascolto) {
                    is Ascolto.InAscolto -> if (ascolto.registra) drawCircle(accento, radius = (14 + 12 * livello.value).dp.toPx(), alpha = .30f)
                    is Ascolto.InAttesa -> arco(-90f, 360f * livello.value)
                    is Ascolto.Trascrive -> arco((gira?.value ?: 0f) - 90f, 90f)
                    else -> Unit
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Image(if (ascolto is Ascolto.InAttesa) Croce else IlMicrofono, contentDescription = null, Modifier.size(24.dp), colorFilter = ColorFilter.tint(accento))
    }
}

@Composable
private fun giro(): State<Float> =
    rememberInfiniteTransition(label = "trascrive").animateFloat(0f, 360f, infiniteRepeatable(tween(900, easing = LinearEasing)), label = "giro")

/** Quante righe si vedono senza scorrere. */
private const val RIGHE = 10

private val IlMicrofono: ImageVector = ImageVector.Builder("Microfono", 24.dp, 24.dp, 24f, 24f).apply {
    path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round) {
        moveTo(12f, 3f)
        arcTo(3f, 3f, 0f, false, true, 15f, 6f)
        lineTo(15f, 11.5f)
        arcTo(3f, 3f, 0f, false, true, 9f, 11.5f)
        lineTo(9f, 6f)
        arcTo(3f, 3f, 0f, false, true, 12f, 3f)
        close()
        moveTo(5.5f, 11.5f)
        arcTo(6.5f, 6.5f, 0f, false, false, 18.5f, 11.5f)
        moveTo(12f, 18f)
        lineTo(12f, 21f)
    }
}.build()

private val Croce: ImageVector = ImageVector.Builder("Croce", 24.dp, 24.dp, 24f, 24f).apply {
    path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f, strokeLineCap = StrokeCap.Round) {
        moveTo(7.5f, 7.5f)
        lineTo(16.5f, 16.5f)
        moveTo(16.5f, 7.5f)
        lineTo(7.5f, 16.5f)
    }
}.build()
