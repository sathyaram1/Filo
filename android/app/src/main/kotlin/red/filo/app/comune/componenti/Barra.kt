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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalWindowInfo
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
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CONTINUA_A_VOCE
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Microfono
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.attivo
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.nomeBreve

const val SCRIVI_A_FILO = "Scrivi a Filo"

/**
 * La barra, sempre in basso. Mostra e cambia la [bozza], che è una per tutta l'app. A destra c'è il [microfono], se c'è,
 * finché non ha un testo, poi l'invio: lo spazio è uno. Mentre si parla, al posto del campo c'è ciò che si è capito.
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
    /** Ciò che si legge quando è vuota, dove quello che si scrive non va a Filo. */
    invito: String = SCRIVI_A_FILO,
    microfono: Microfono? = null,
) = Column(modifier.fillMaxWidth()) {
    val tolti by bozza.tolti.collectAsState()
    if (tolti.isNotEmpty()) {
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio)).premibile { bozza.rimettiITolti() }.heightIn(min = Tema.polpastrello).padding(horizontal = 20.dp),
            contentAlignment = Alignment.CenterStart,
        ) { Rimetti(tolti.singleOrNull()?.nomeBreve ?: "tutti e ${tolti.size}") }
    }
    CorpoDellaBarra(bozza, alInvio, menu, alFuoco, fuoco, invito, microfono)
}

@Composable
private fun CorpoDellaBarra(bozza: Bozza, alInvio: () -> Unit, menu: Menu?, alFuoco: (Boolean) -> Unit, fuoco: FocusRequester, invito: String, microfono: Microfono?) {
    val contenuto by bozza.contenuto.collectAsState()
    var valore by remember { mutableStateOf(contenuto.testo.colCursore()) }
    // Dove si è toccato il testo capito a voce: lì va il cursore, appena quel testo arriva nella barra.
    var toccato by remember { mutableStateOf<Int?>(null) }
    // Si confronta con la bozza di adesso, non con quella disegnata: una lettera appena battuta verrebbe tolta. Guarda anche il
    // campo: scritta e messa da parte prima di un disegno, la bozza torna vuota senza che qui si veda cambiare.
    LaunchedEffect(contenuto.testo, valore.text) {
        bozza.contenuto.value.testo.let { if (it != valore.text) valore = it.colCursore(toccato) }
        toccato = null
    }
    var scrive by remember { mutableStateOf(false) }
    val ascolto = microfono?.stato?.collectAsState()?.value ?: Ascolto.Assente
    val voce by remember(microfono) { microfono?.menu ?: flowOf(null) }.collectAsState(null)
    val gestoreFuoco = LocalFocusManager.current
    LaunchedEffect(ascolto.attivo) { if (ascolto.attivo) gestoreFuoco.clearFocus() }
    // Il campo si toglie quando ha già lasciato la tastiera: prima, chi ha la barra non saprebbe che non si scrive più.
    val siParla = ascolto.attivo && !scrive
    if (microfono != null) MentreAscolta(microfono, ascolto)
    val ambiente = LocalAmbiente.current
    var dove by remember { mutableStateOf(Rect.Zero) }
    val (ricevente, sopra) = riceve { bozza.allega(it.allegato) }
    val stati by bozza.stati.collectAsState()
    val piena = contenuto.testo.isNotBlank() || contenuto.allegati.any { stati[it.chi]?.siUsa != false }
    val forma = RoundedCornerShape(28.dp)

    // Una finestra che si sta ancora aprendo non prende la tastiera: la richiesta aspetta che sia davanti.
    val vuoleLaTastiera by bozza.vuoleLaTastiera.collectAsState()
    val davanti = LocalWindowInfo.current.isWindowFocused
    val tastiera = LocalSoftwareKeyboardController.current
    LaunchedEffect(vuoleLaTastiera, davanti, ascolto.attivo) {
        if (vuoleLaTastiera && davanti && !ascolto.attivo) {
            fuoco.requestFocus()
            tastiera?.show()
            bozza.tastieraAperta()
        }
    }

    Column(
        Modifier.fillMaxWidth().then(ricevente).clip(forma).background(Tema.pieno)
            .background(if (ascolto is Ascolto.InAscolto) Tema.accento.copy(alpha = Tema.VELO_ACCESO) else Color.Transparent)
            .border(2.dp, if (sopra || ascolto is Ascolto.InAscolto) Tema.accento else Color.Transparent, forma),
    ) {
        // Il campo si misura per primo: con la tastiera aperta e i caratteri grandi cedono posto gli argomenti.
        if (contenuto.allegati.isNotEmpty()) ArgomentiInBarra(bozza, contenuto.allegati, Modifier.weight(1f, fill = false))
        Row(Modifier.heightIn(min = Tema.riga), verticalAlignment = Alignment.CenterVertically) {
            if (siParla && microfono != null) {
                SiSente(microfono, ascolto, invito, Modifier.weight(1f)) { dove ->
                    toccato = dove
                    microfono.trattieni()
                    bozza.apriLaTastiera()
                }
            } else Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                // La forma nuova del campo avvisa di ogni lettera un attimo dopo: chi invia di fretta perderebbe l'ultima.
                @Suppress("DEPRECATION")
                BasicTextField(
                    valore,
                    // Una finestra che si chiude ridà il testo che aveva: scriverlo riempirebbe una barra già svuotata.
                    { nuovo -> val cambiato = nuovo.text != valore.text; valore = nuovo; if (cambiato) bozza.scrivi(nuovo.text) },
                    Modifier.fillMaxWidth().focusRequester(fuoco)
                        .onFocusChanged {
                            // Smesso di scrivere, «Rimetti» non serve più e non resta sulla casa.
                            if (scrive && !it.isFocused) bozza.scordaITolti()
                            scrive = it.isFocused
                            alFuoco(it.isFocused)
                        }
                        .onGloballyPositioned { dove = it.boundsInRoot() }
                        // Cancellando ancora, a testo finito, se ne va l'ultima cosa allegata.
                        .onPreviewKeyEvent { tasto ->
                            val ultimo = contenuto.allegati.lastOrNull().takeIf { tasto.key == Key.Backspace && tasto.type == KeyEventType.KeyDown && valore.text.isEmpty() }
                            ultimo?.let(bozza::togli) != null
                        }
                        .semantics {
                            contentDescription = invito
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
                        // Coi caratteri ingranditi va a capo: dentro un sito dice di chi è, e la fine è ciò che conta.
                        if (valore.text.isEmpty()) BasicText(invito, style = Tema.testo.copy(color = Tema.coloreTenue), maxLines = 3, overflow = TextOverflow.Ellipsis)
                        campo()
                    }
                }
                if (!scrive && valore.text.isEmpty()) {
                    // Chi usa la lettura dello schermo trova il campo, non due cose con lo stesso nome.
                    Box(Modifier.matchParentSize().clearAndSetSemantics {}.premibile(menu) { fuoco.requestFocus() })
                }
            }
            if (microfono != null && (ascolto.attivo || ascolto == Ascolto.Riposo && contenuto.testo.isBlank())) {
                FacciaDelMicrofono(microfono, ascolto, voce)
            } else if (piena) {
                val sua = if (microfono == null || ascolto == Ascolto.Assente) null
                else voce?.let { m -> m.copy(voci = listOf(VoceDiMenu(CONTINUA_A_VOCE) { microfono.continua(valore.selection.end) }) + m.voci) }
                Box(
                    Modifier.size(Tema.riga).clip(forma).premibile(sua, alInvio).semantics { contentDescription = "Invia" },
                    contentAlignment = Alignment.Center,
                ) { Image(Invio, contentDescription = null, Modifier.size(24.dp), colorFilter = ColorFilter.tint(Tema.accento)) }
            }
        }
    }
}

private fun String.colCursore(dove: Int? = null) = TextFieldValue(this, TextRange((dove ?: length).coerceIn(0, length)))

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
