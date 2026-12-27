package red.filo.app.comune.componenti

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.nomeBreve

const val SCRIVI_A_FILO = "Scrivi a Filo"

/**
 * La barra, sempre in basso. Mostra e cambia la [bozza], che è una per tutta l'app. A destra c'è [aRiposo] (il microfono)
 * finché è vuota, poi l'invio: lo spazio è uno.
 */
@Composable
fun Barra(
    bozza: Bozza,
    alInvio: () -> Unit,
    modifier: Modifier = Modifier,
    /** Si vede solo da vuota: quando si scrive la pressione lunga è quella del testo, per scegliere e incollare. */
    menu: Menu? = null,
    alFuoco: (Boolean) -> Unit = {},
    /** Per aprire la tastiera da fuori: una cosa appena incollata, una frase ripresa. */
    fuoco: FocusRequester = remember { FocusRequester() },
    aRiposo: @Composable () -> Unit = {},
) = Column(modifier.fillMaxWidth()) {
    val tolti by bozza.tolti.collectAsState()
    if (tolti.isNotEmpty()) {
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio)).premibile { bozza.rimettiITolti() }.heightIn(min = Tema.polpastrello).padding(horizontal = 20.dp),
            contentAlignment = Alignment.CenterStart,
        ) { Rimetti(tolti.singleOrNull()?.nomeBreve ?: "tutti e ${tolti.size}") }
    }
    CorpoDellaBarra(bozza, alInvio, menu, alFuoco, aRiposo)
}

@Composable
private fun CorpoDellaBarra(bozza: Bozza, alInvio: () -> Unit, menu: Menu?, alFuoco: (Boolean) -> Unit, aRiposo: @Composable () -> Unit) {
    val contenuto by bozza.contenuto.collectAsState()
    var valore by remember { mutableStateOf(contenuto.testo.colCursoreInFondo()) }
    // Si confronta con la bozza di adesso, non con quella disegnata: una lettera appena battuta verrebbe tolta.
    LaunchedEffect(contenuto.testo) { bozza.contenuto.value.testo.let { if (it != valore.text) valore = it.colCursoreInFondo() } }
    var scrive by remember { mutableStateOf(false) }
    val ambiente = LocalAmbiente.current
    var dove by remember { mutableStateOf(Rect.Zero) }
    val (ricevente, sopra) = riceve { bozza.allega(it.allegato) }
    val stati by bozza.stati.collectAsState()
    val piena = contenuto.testo.isNotBlank() || contenuto.allegati.any { stati[it.chi]?.siUsa != false }
    val forma = RoundedCornerShape(28.dp)
    val tolti by bozza.tolti.collectAsState()

    // Una finestra che si sta ancora aprendo non prende la tastiera: la richiesta aspetta che sia davanti.
    val vuoleLaTastiera by bozza.vuoleLaTastiera.collectAsState()
    val davanti = LocalWindowInfo.current.isWindowFocused
    val tastiera = LocalSoftwareKeyboardController.current
    LaunchedEffect(vuoleLaTastiera, davanti) {
        if (vuoleLaTastiera && davanti) {
            fuoco.requestFocus()
            tastiera?.show()
            bozza.tastieraAperta()
        }
    }

    Column(modifier.fillMaxWidth()) {
    if (tolti.isNotEmpty()) {
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio)).premibile { bozza.rimettiITolti() }.heightIn(min = Tema.polpastrello).padding(horizontal = 20.dp),
            contentAlignment = Alignment.CenterStart,
        ) { Rimetti(tolti.singleOrNull()?.nomeBreve ?: "tutti e ${tolti.size}") }
    }
    Column(
        Modifier.fillMaxWidth().then(ricevente).clip(forma).background(Tema.pieno)
            .border(2.dp, if (sopra) Tema.accento else Color.Transparent, forma),
    ) {
        // Il campo si misura per primo: con la tastiera aperta e i caratteri grandi cedono posto gli argomenti.
        if (contenuto.allegati.isNotEmpty()) ArgomentiInBarra(bozza, contenuto.allegati, Modifier.weight(1f, fill = false))
        Row(Modifier.heightIn(min = Tema.riga), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                // La forma nuova del campo avvisa di ogni lettera un attimo dopo: chi invia di fretta perderebbe l'ultima.
                @Suppress("DEPRECATION")
                BasicTextField(
                    valore,
                    { valore = it; bozza.scrivi(it.text) },
                    Modifier.fillMaxWidth().focusRequester(fuoco).onFocusChanged { scrive = it.isFocused; alFuoco(it.isFocused) }
                        .onGloballyPositioned { dove = it.boundsInRoot() }
                        // Cancellando ancora, a testo finito, se ne va l'ultima cosa allegata.
                        .onPreviewKeyEvent { tasto ->
                            val ultimo = contenuto.allegati.lastOrNull().takeIf { tasto.key == Key.Backspace && tasto.type == KeyEventType.KeyDown && valore.text.isEmpty() }
                            ultimo?.let(bozza::togli) != null
                        }
                        .semantics {
                            contentDescription = SCRIVI_A_FILO
                            menu?.let { customActions = listOf(CustomAccessibilityAction("Apri il menu") { ambiente.apri(it, dove); true }) }
                        }
                        .padding(start = 20.dp, top = 16.dp, bottom = 16.dp, end = 8.dp),
                    textStyle = Tema.testo,
                    cursorBrush = SolidColor(Tema.accento),
                    maxLines = 5,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { if (piena) alInvio() }),
                ) { campo ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (valore.text.isEmpty()) BasicText(SCRIVI_A_FILO, style = Tema.testo.copy(color = Tema.coloreTenue), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        campo()
                    }
                }
                if (!scrive && valore.text.isEmpty()) {
                    // Chi usa la lettura dello schermo trova il campo, non due cose con lo stesso nome.
                    Box(Modifier.matchParentSize().clearAndSetSemantics {}.premibile(menu) { fuoco.requestFocus() })
                }
            }
            if (piena) {
                Box(
                    Modifier.size(Tema.riga).clip(forma).premibile(alTocco = alInvio).semantics { contentDescription = "Invia" },
                    contentAlignment = Alignment.Center,
                ) { Image(Invio, contentDescription = null, Modifier.size(24.dp), colorFilter = ColorFilter.tint(Tema.accento)) }
            } else {
                aRiposo()
            }
        }
    }
}

private fun String.colCursoreInFondo() = TextFieldValue(this, TextRange(length))

/** Una cosa allegata, sopra il testo. La toglie solo la «×»: toccare un testo tagliato lo apre intero, come ovunque. */
@Composable
private fun InBarra(allegato: Allegato, togli: () -> Unit) {
    var aperto by remember { mutableStateOf(false) }
    var tagliato by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.weight(1f).then(if (tagliato) Modifier.premibile { aperto = !aperto } else Modifier)
                .heightIn(min = Tema.polpastrello, max = ALTEZZA_ALLEGATO)
                .then(if (aperto) Modifier.verticalScroll(rememberScrollState()) else Modifier)
                .padding(start = 20.dp, top = 8.dp, bottom = 8.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            BasicText(
                allegato.nomeBreve,
                style = Tema.testoTenue,
                maxLines = if (aperto) Int.MAX_VALUE else 1,
                overflow = TextOverflow.Ellipsis,
                onTextLayout = { if (it.hasVisualOverflow) tagliato = true },
            )
        }
        Box(
            Modifier.size(Tema.riga, Tema.polpastrello).premibile(alTocco = togli).semantics { contentDescription = "Togli ${allegato.nomeBreve}" },
            contentAlignment = Alignment.Center,
        ) { BasicText("×", Modifier.clearAndSetSemantics {}, style = Tema.testo.copy(color = Tema.coloreTenue)) }
    }
}

/** Un allegato lunghissimo, aperto, scorre qui dentro: la barra non copre la schermata. */
private val ALTEZZA_ALLEGATO = 240.dp

/** L'aeroplanino di carta. */
private val Invio: ImageVector = ImageVector.Builder("Invio", 24.dp, 24.dp, 24f, 24f).apply {
    path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round) {
        moveTo(21f, 3.5f)
        lineTo(3f, 10.5f)
        lineTo(10f, 13.8f)
        lineTo(13.5f, 21f)
        close()
        moveTo(21f, 3.5f)
        lineTo(10f, 13.8f)
    }
}.build()
