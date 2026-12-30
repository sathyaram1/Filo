package red.filo.app.aree.sopraleapp

import android.content.ClipDescription
import android.content.ClipboardManager
import android.os.Build
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.draganddrop.dragAndDropTarget
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draganddrop.DragAndDropEvent
import androidx.compose.ui.draganddrop.DragAndDropTarget
import androidx.compose.ui.draganddrop.toAndroidDragEvent
import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreInterceptKeyBeforeSoftKeyboard
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.INCOLLA_E_CHIEDI
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.allegatoDa
import red.filo.app.comune.componenti.incolla
import red.filo.app.comune.componenti.menuDellaBarra
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.chi

/** Come Invio: la riga accesa, o la domanda. */
internal fun Servizi.manda() {
    aree.risultati?.let { return it.invio() }
    val contenuto = bozza.prendi()
    if (!contenuto.vuoto) ambito.launch { aree.domande?.manda(contenuto) }
}

/** Al telefono sbloccato: ciò che la casa ha sopra la sua barra o, mandata una domanda, la risposta. [nelFilo]: la risposta non ci sta. */
@Composable
internal fun BarraSopra(servizi: Servizi, sessione: Sessione, chiudi: () -> Unit, nelFilo: (Long) -> Unit) {
    val scritto by servizi.bozza.contenuto.collectAsState()
    val stati by servizi.bozza.stati.collectAsState()
    val discorso by discorso(servizi, sessione.apertura)
    val risultati = servizi.aree.risultati
    LaunchedEffect(discorso?.domanda?.id) { sessione.mandata = false }
    // Una frase che non è diventata una domanda, come una chiave incollata: sopra la barra torna ciò che c'era.
    LaunchedEffect(sessione.mandata) { if (sessione.mandata) { delay(2_000); sessione.mandata = false } }

    val vuota = scritto.testo.isBlank() && scritto.allegati.none { stati[it.chi]?.siUsa != false }
    val righe = !vuota || discorso == null && !sessione.mandata
    var avviso by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(scritto) { if (!scritto.vuoto) avviso = null }
    val (ricevente, sopra) = riceveDaFuori(servizi) { avviso = it }

    InBasso(
        chiudi, ricevente, sopra,
        barra = { modifier ->
            // Fra i risultati e la barra: è la riga più vicina al pollice, e non si muove quando loro crescono.
            if (vuota && righe) CopiatoAdesso(servizi) { avviso = "Ciò che hai copiato non si apre" }
            avviso?.let { RigaDiTesto(it, alTocco = null) }
            sessione.tolte?.let { tolte -> RigaDiTesto("Tolta dal filo · Rimetti") { sessione.tolte = null; tolte.rimetti(servizi) } }
            Barra(
                servizi.bozza, servizi::manda, modifier,
                menu = menuDellaBarra(servizi, 0, {}, { avviso = "Ciò che hai copiato non si apre" }),
                alFuoco = { risultati?.fuoco(it) },
            )
        },
        // I risultati scorrono da sé, e dentro un'altra cosa che scorre non si misurano.
        scorre = !righe,
        allungata = { discorso?.risposta?.let(nelFilo) },
    ) {
        key(righe) {
            if (righe) {
                val fuoco = LocalFocusManager.current
                CompositionLocalProvider(LocalFocusManager provides remember(fuoco) { TieneLaTastiera(fuoco) }) { risultati?.Righe(Modifier.fillMaxWidth()) }
            } else {
                discorso?.takeIf { !sessione.mandata }?.let { LaRisposta(servizi, it) { tolte -> sessione.tolte = tolte } }
            }
            // Dopo le righe, che ne hanno uno loro: vince l'ultimo, e da qui «indietro» chiude tutto in un colpo.
            BackHandler(onBack = chiudi)
        }
    }
}

/** In casa dopo Invio la tastiera se ne va. Qui resta: la risposta arriva sopra la barra, pronta per la domanda dopo. */
private class TieneLaTastiera(vero: FocusManager) : FocusManager by vero {
    override fun clearFocus(force: Boolean) {}
}

/** La barra appoggiata alla tastiera, col fondo pieno sotto di sé e sotto ciò che le sta sopra. Il resto è dell'altra app: toccarlo chiude. */
@Composable
internal fun InBasso(
    chiudi: () -> Unit,
    modifier: Modifier = Modifier,
    sopra: Boolean = false,
    scorre: Boolean = true,
    allungata: () -> Unit = {},
    barra: @Composable (Modifier) -> Unit,
    contenuto: @Composable ColumnScope.() -> Unit,
) {
    val chiudiAdesso by rememberUpdatedState(chiudi)
    val bordi = WindowInsets.safeDrawing
    BoxWithConstraints(Modifier.fillMaxSize().indietroPrimaDellaTastiera().pointerInput(Unit) { detectTapGestures { chiudiAdesso() } }) {
        val coperto = bordi.asPaddingValues()
        val spazio = maxHeight - coperto.calculateTopPadding() - coperto.calculateBottomPadding()
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().then(modifier)
                .pointerInput(Unit) { detectTapGestures {} }
                .background(Tema.sfondo).border(2.dp, if (sopra) Tema.accento else Color.Transparent)
                .windowInsetsPadding(bordi.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                .heightIn(max = spazio),
        ) {
            val scorrimento = rememberScrollState()
            val allungataAdesso by rememberUpdatedState(allungata)
            // Prima di misurarsi dice il massimo.
            val fuori = scorre && scorrimento.maxValue in 1 until Int.MAX_VALUE
            LaunchedEffect(fuori) { if (fuori) allungataAdesso() }
            Column(Modifier.weight(1f, fill = false).heightIn(max = spazio * QUANTO).then(if (scorre) Modifier.verticalScroll(scorrimento) else Modifier), content = contenuto)
            barra(Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp))
        }
    }
}

/** Quanta parte dello spazio libero può coprire ciò che sta sopra la barra: l'app sotto deve restare visibile. */
private const val QUANTO = 0.6f

/**
 * Il primo «indietro» Android lo darebbe alla tastiera, e per chiudere ne servirebbero due. Dal 16 passa da una lista, dove
 * vince chi sta sopra; prima è un tasto, che si può prendere per primi.
 */
@Composable
private fun Modifier.indietroPrimaDellaTastiera(): Modifier {
    val indietro = LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
    val attivita = LocalActivity.current
    DisposableEffect(attivita, indietro) {
        if (Build.VERSION.SDK_INT < 33 || attivita == null || indietro == null) return@DisposableEffect onDispose {}
        val prima = OnBackInvokedCallback(indietro::onBackPressed)
        attivita.onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_OVERLAY, prima)
        onDispose { attivita.onBackInvokedDispatcher.unregisterOnBackInvokedCallback(prima) }
    }
    return onPreInterceptKeyBeforeSoftKeyboard { tasto ->
        if (tasto.key != Key.Back || indietro == null) return@onPreInterceptKeyBeforeSoftKeyboard false
        if (tasto.type == KeyEventType.KeyUp) indietro.onBackPressed()
        true
    }
}

/** Quante volte si è lasciata lì la proposta di un certo testo copiato. Non si salva: due minuti dopo non serve più. */
private object Ignorata {
    var quando = 0L
    var volte = 0
}

/** Il testo copiato da poco, che è la strada più corta per usare ciò che si vede. Si sa che c'è: si legge solo al tocco. */
@Composable
private fun CopiatoAdesso(servizi: Servizi, illeggibile: () -> Unit) {
    val appunti = LocalContext.current.getSystemService(ClipboardManager::class.java)
    val davanti = LocalWindowInfo.current.isWindowFocused
    var quando by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(davanti) {
        // Android lo dice solo a chi è davanti.
        if (!davanti || quando != null) return@LaunchedEffect
        val copiato = appunti.primaryClipDescription?.takeIf { it.siPropone(System.currentTimeMillis()) } ?: return@LaunchedEffect
        if (Ignorata.quando != copiato.timestamp) { Ignorata.quando = copiato.timestamp; Ignorata.volte = 0 }
        if (Ignorata.volte++ < VOLTE) quando = copiato.timestamp
    }
    if (quando != null) RigaDiTesto(INCOLLA_E_CHIEDI) { Ignorata.volte = VOLTE; incolla(servizi, {}, illeggibile) }
}

private const val VOLTE = 2
private const val DA_POCO = 2 * 60_000L

/** Un testo, di adesso, e non una password: chi la copia lo segna, anche dove Android non ne ha ancora il nome. */
internal fun ClipDescription.siPropone(adesso: Long) =
    hasMimeType("text/*") && adesso - timestamp in 0..DA_POCO && extras?.getBoolean("android.content.extra.IS_SENSITIVE") != true

/** Testo, link e immagini trascinati da un'altra app, dove Android lascia che la si veda insieme a Filo. → e se ci si sta sopra. */
@Composable
private fun riceveDaFuori(servizi: Servizi, avvisa: (String) -> Unit): Pair<Modifier, Boolean> {
    val attivita = LocalActivity.current
    var dentro by remember { mutableIntStateOf(0) }
    val bersaglio = remember {
        object : DragAndDropTarget {
            override fun onEntered(event: DragAndDropEvent) { dentro = 1 }
            override fun onExited(event: DragAndDropEvent) { dentro = 0 }
            override fun onEnded(event: DragAndDropEvent) { dentro = 0 }

            override fun onDrop(event: DragAndDropEvent): Boolean {
                val arrivo = event.toAndroidDragEvent()
                val dati = arrivo.clipData ?: return false
                // Senza, l'indirizzo di un'immagine c'è e non si apre.
                attivita?.requestDragAndDropPermissions(arrivo)
                servizi.ambito.launch {
                    // Un'altra app non fa leggere a Filo i file di Filo.
                    val miei = servizi.contesto.packageName
                    val cose = (0 until dati.itemCount).map(dati::getItemAt).filter { it.uri?.authority?.substringAfterLast('@')?.startsWith(miei) != true }
                        .mapNotNull { runCatching { allegatoDa(servizi.contesto, it) }.getOrNull() }
                    withContext(Dispatchers.Main) { if (cose.isEmpty()) avvisa("Ciò che hai trascinato non si apre") else cose.forEach(servizi.bozza::allega) }
                }
                return true
            }
        }
    }
    return Modifier.dragAndDropTarget({ true }, bersaglio) to (dentro > 0)
}

/** L'ultima cosa chiesta da qui, e ciò che ne è venuto. */
internal data class Discorso(val domanda: Evento, val seguito: List<Evento>) {
    val risposta get() = seguito.lastOrNull { (it.cosa as? CosaNelFilo.Risposta)?.testo?.isNotBlank() == true }?.id
}
