package red.filo.app.aree.casa

import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.Crossfade
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.mandatorySystemGestures
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Navigazione
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.BarreDiAndroid
import red.filo.app.comune.componenti.IconaColNome
import red.filo.app.comune.componenti.Icone
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.LocalSfondoScuro
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.menuDellaBarra
import red.filo.app.comune.componenti.riceve
import red.filo.app.comune.componenti.sfondoDelTelefonoScuro
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.RiquadroInCasa.Dove
import red.filo.app.comune.contratti.Scorciatoia
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.mettiDaParte

/** Ciò che la casa mostra in un momento. */
data class VistaDellaCasa(
    val quattro: List<AppInstallata?>,
    val riga: NellaRiga? = null,
    val tutte: List<AppInstallata>? = null,
    val ferme: Map<Int, String> = emptyMap(),
    val escluse: Set<String> = emptySet(),
)

@Composable
fun SchermataCasa(casa: StatoDellaCasa) {
    val attivita = LocalActivity.current
    val fuoco = LocalFocusManager.current
    var volte by remember { mutableIntStateOf(0) }
    // Prima del primo disegno: chi riaccende lo schermo trova già le app di adesso.
    LifecycleEventEffect(Lifecycle.Event.ON_START) { casa.comparsa(); volte++ }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { if (attivita?.isChangingConfigurations != true) fuoco.clearFocus() }
    val quattro by casa.quattro.app.collectAsState(remember { casa.quattro.appAdesso() })
    val riga by casa.riga.riga.collectAsState(null)
    val tutte by casa.servizi.app.tutte.collectAsState()
    val ferme by remember { casa.quattro.bloccate }.collectAsState(emptyMap())
    val escluse by remember { casa.quattro.escluse }.collectAsState(emptySet())
    // La finestra con cui Android dà quel ruolo passa davanti senza fermare Filo: si riguarda a ogni ripresa.
    var casaDelTelefono by remember { mutableStateOf(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        casaDelTelefono = casa.servizi.permessi.stato(Permesso.CASA) == StatoPermesso.DATO && (attivita as? AttivitaPrincipale)?.dentroUnAltraApp != true
    }
    DisegnoCasa(casa, VistaDellaCasa(quattro, riga, tutte, ferme, escluse), sfondoDelTelefonoScuro(), volte, casaDelTelefono)
}

/** [volte]: cresce ogni volta che la casa ricompare. [casaDelTelefono]: Filo è la schermata iniziale di Android. */
@Composable
fun DisegnoCasa(casa: StatoDellaCasa, vista: VistaDellaCasa, sfondoScuro: Boolean, volte: Int = 0, casaDelTelefono: Boolean = false) {
    val servizi = casa.servizi
    val navigazione = servizi.navigazione
    val ambiente = LocalAmbiente.current
    val gestoreFuoco = LocalFocusManager.current
    val fuoco = remember { FocusRequester() }
    var scrive by remember { mutableStateOf(false) }
    val scritto by servizi.bozza.contenuto.collectAsState()
    val pila by navigazione.pila.collectAsState()
    val filo = remember { servizi.aree.schermate.find { it.nome == Navigazione.FILO } }
    val cima = pila.last()
    val lato = when (cima.schermata) { Navigazione.TUTTE_LE_APP -> 1; Navigazione.FILO -> -1; else -> 0 }
    val slitta = rememberSlitta(lato, filo != null) { meta ->
        when (meta) { 1 -> navigazione.apri(Navigazione.TUTTE_LE_APP); -1 -> navigazione.apri(Navigazione.FILO); else -> navigazione.indietro() }
    }
    // Mentre sale il filo resta sul punto che mostrava, anche se la navigazione è già alla casa.
    val puntoDelFilo = remember { arrayOf(cima.argomento) }
    if (lato == -1) puntoDelFilo[0] = cima.argomento else if (slitta.chiusa) puntoDelFilo[0] = null
    // Tiene dov'era arrivato a leggere chi lo copre coi risultati. Chiuso, o portato altrove, riparte da capo.
    val letture = rememberSaveableStateHolder()
    val lettura = if (lato == -1 || slitta.filoInVista) "${puntoDelFilo[0]}" else null
    val letturaDiPrima = remember { arrayOf<String?>(null) }
    LaunchedEffect(lettura) {
        letturaDiPrima[0]?.takeIf { it != lettura }?.let(letture::removeState)
        letturaDiPrima[0] = lettura
    }
    // Nel filo si risponde leggendo: i risultati lo coprono solo quando c'è scritto qualcosa. Un argomento che non si può
    // usare resta nella barra dopo l'invio, e non li tiene aperti da solo.
    val stati by servizi.bozza.stati.collectAsState()
    val cerca = scritto.testo.isNotBlank() || lato >= 0 && scritto.allegati.any { stati[it.chi]?.siUsa != false } || scrive && lato == 0

    // Il tasto casa toglie la tastiera anche se in casa si è già. L'elenco che si chiude perché si è toccata la barra, no.
    val tasti by navigazione.mosse.collectAsState()
    val tastiDiPrima = remember { intArrayOf(tasti) }
    val perScrivere = remember { booleanArrayOf(false) }
    LaunchedEffect(tasti) {
        if (perScrivere[0]) perScrivere[0] = false
        else if (lato >= 0) gestoreFuoco.clearFocus()
        else if (tasti != tastiDiPrima[0]) {
            // Chi scrive e chiede il filo, anche quello che ha già davanti, lo vuole vedere: i risultati lo coprirebbero.
            gestoreFuoco.clearFocus()
            if (servizi.bozza.contenuto.value.testo.isNotBlank()) servizi.mettiDaParte()
        }
        tastiDiPrima[0] = tasti
    }
    // Chi va all'elenco con una parola scritta a metà ha cambiato strada: i risultati lo coprirebbero.
    LaunchedEffect(lato) { if (lato == 1) servizi.mettiDaParte() }
    // Mandata una domanda si va al filo, e i risultati che toglierebbero la tastiera non ci sono già più.
    val risultati = servizi.aree.risultati
    if (risultati != null) {
        val chiuse by risultati.chiuse.collectAsState()
        val alPrimo = remember { chiuse }
        LaunchedEffect(chiuse) { if (chiuse != alPrimo) gestoreFuoco.clearFocus() }
    }
    // Una cosa arrivata nella barra: adesso si scrive cosa farne.
    var allegati by remember { mutableIntStateOf(scritto.allegati.size) }
    LaunchedEffect(scritto.allegati.size) {
        if (scritto.allegati.size > allegati) runCatching { fuoco.requestFocus() }
        allegati = scritto.allegati.size
    }

    // Dalla casa del telefono non c'è dove tornare. Finché Filo è un'app come le altre, «indietro» ne esce.
    BackHandler(enabled = lato == 0 && casaDelTelefono) {}
    PredictiveBackHandler(enabled = lato != 0) { passi ->
        try {
            passi.collect { slitta.indietro(it.progress) }
            navigazione.indietro()
        } catch (annullato: CancellationException) {
            slitta.lascia(0f)
            throw annullato
        }
    }
    BackHandler(enabled = cerca) { gestoreFuoco.clearFocus(); servizi.mettiDaParte() }

    BarreDiAndroid(if (cerca || slitta.coperta) isSystemInDarkTheme() else sfondoScuro)

    // Un'app portata fuori dall'elenco: l'elenco si toglie da davanti, e si vedono i quattro posti.
    val portata = ambiente.cosa?.origine is AppInstallata && lato == 1
    // La striscia in fondo è dei gesti di Android: la barra ci sta sopra, e lì la casa non ascolta.
    val bordi = WindowInsets.safeDrawing.union(WindowInsets.mandatorySystemGestures.only(WindowInsetsSides.Vertical))
    Box(Modifier.fillMaxSize().onSizeChanged { slitta.altezza = it.height.toFloat().coerceAtLeast(1f) }) {
        if (cerca) Box(Modifier.fillMaxSize().background(Tema.sfondo))
        else Box(Modifier.fillMaxSize().graphicsLayer { translationY = scostamento(slitta); alpha = if (portata) 0f else 1f }.background(Tema.sfondo))
        Column(Modifier.fillMaxSize().windowInsetsPadding(bordi).trascina(slitta, acceso = !cerca)) {
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (cerca) {
                    risultati?.Righe(Modifier.align(Alignment.BottomStart))
                } else {
                    CompositionLocalProvider(LocalSfondoScuro provides sfondoScuro) {
                        InCasa(casa, vista, slitta, filo != null, volte, if (portata) Modifier else Modifier.finoAlPiano(slitta, bordi))
                    }
                    SopraLaCasa(casa, vista, slitta, portata, volte)
                    if (filo != null && slitta.filoInVista) {
                        Box(Modifier.fillMaxSize().clipToBounds().graphicsLayer { translationY = scostamento(slitta) }.copreIlTocco()) {
                            letture.SaveableStateProvider("${puntoDelFilo[0]}") { filo.contenuto(puntoDelFilo[0]) }
                        }
                    }
                }
            }
            // Ciò che parla di una cosa appena arrivata nella barra: i risultati, che le stanno sopra, la coprirebbero.
            // Lo stesso vale per il filo, che copre la casa: lì si parla a Filo leggendo.
            if ((cerca || slitta.coperta) && vista.riga?.proposta?.nellaBarra == true) Riga(casa, vista.riga, coperta = false)
            Barra(
                servizi.bozza,
                alInvio = { risultati?.invio() },
                modifier = Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp),
                menu = menuDellaBarra(servizi, volte, { runCatching { fuoco.requestFocus() } }, { casa.riga.avvisa("Ciò che hai copiato non si apre") }),
                alFuoco = { preso ->
                    scrive = preso
                    risultati?.fuoco(preso)
                    if (preso && navigazione.pila.value.last().schermata == Navigazione.TUTTE_LE_APP) { perScrivere[0] = true; navigazione.indietro() }
                },
                fuoco = fuoco,
                microfono = servizi.aree.microfono,
            )
        }
    }
}

/** Dove sta il piano che copre la casa: sotto lo schermo se è l'elenco, sopra se è il filo. */
private fun scostamento(slitta: Slitta) = slitta.posizione.let { if (it >= 0) (1 - it) * slitta.altezza else -(1 + it) * slitta.altezza }

/**
 * Della casa si vede solo ciò che il piano non ha ancora coperto. Il piano ha lo sfondo sotto la casa, perché arrivi fino ai
 * bordi senza passare sopra la barra: senza questo taglio le app e la riga si vedrebbero fra le sue voci.
 */
private fun Modifier.finoAlPiano(slitta: Slitta, bordi: WindowInsets) = drawWithContent {
    val inizio = bordi.getTop(this)
    val posizione = slitta.posizione
    if (posizione == 0f) return@drawWithContent drawContent()
    val sopra = if (posizione < 0) -posizione * slitta.altezza - inizio else 0f
    val sotto = if (posizione > 0) (1 - posizione) * slitta.altezza - inizio else size.height
    if (sotto > sopra) clipRect(top = sopra, bottom = sotto) { this@drawWithContent.drawContent() }
}

/** Il dito su un piano non arriva alla casa che c'è sotto, neanche dove il piano è vuoto. */
private fun Modifier.copreIlTocco() = pointerInput(Unit) {}

@Composable
private fun InCasa(casa: StatoDellaCasa, vista: VistaDellaCasa, slitta: Slitta, colFilo: Boolean, volte: Int, modifier: Modifier) {
    val navigazione = casa.servizi.navigazione
    val vibra = LocalHapticFeedback.current
    val pagina = remember { casa.haSchermata(Navigazione.PAGINA_DI_FILO) }
    val vie = buildList {
        add(CustomAccessibilityAction("Apri tutte le app") { navigazione.apri(Navigazione.TUTTE_LE_APP); true })
        if (colFilo) add(CustomAccessibilityAction("Apri il filo") { navigazione.apri(Navigazione.FILO); true })
        if (pagina) add(CustomAccessibilityAction("Apri le impostazioni di Filo") { navigazione.apri(Navigazione.PAGINA_DI_FILO); true })
    }
    val riquadro = casa.servizi.aree.riquadro
    val dove by remember { riquadro?.dove ?: MutableStateFlow(null) }.collectAsState()
    val altra = if (dove == Dove.SOPRA) Dove.SOTTO else Dove.SOPRA
    val (nelVuoto, sulVuoto) = riceve { riquadro?.lasciata(it, Dove.SOPRA) }
    val (sullaRiga, passaLaRiga) = riceve { riquadro?.lasciata(it, altra) }
    val (sulleApp, vicinoAlleApp) = riceve { riquadro?.lasciata(it, Dove.SOTTO) }
    val (suDiSe, fermo) = riceve {}
    val meta = when {
        fermo || LocalAmbiente.current.cosa?.let { riquadro?.eLui(it) } != true -> null
        passaLaRiga -> altra
        vicinoAlleApp -> Dove.SOTTO
        sulVuoto -> Dove.SOPRA
        else -> null
    }.takeIf { it != dove }
    Box(modifier.fillMaxSize().then(nelVuoto).then(if (slitta.lato != 0) Modifier.clearAndSetSemantics {} else Modifier)) {
        if (pagina) {
            Box(Modifier.fillMaxSize().pointerInput(Unit) {
                detectTapGestures(onLongPress = { vibra.performHapticFeedback(HapticFeedbackType.LongPress); navigazione.apri(Navigazione.PAGINA_DI_FILO) })
            })
        }
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth()) {
            val disegnoDelRiquadro: @Composable () -> Unit = {
                // Per ultimo, con ciò che avanza: su uno schermo basso cede lui il posto.
                if (riquadro != null && dove != null) Box(Modifier.weight(1f, fill = false).then(suDiSe)) { riquadro.Disegno(Modifier.fillMaxWidth()) }
            }
            if (dove == Dove.SOPRA) disegnoDelRiquadro()
            // Il posto della riga c'è sempre: quando compare, le app e la barra non si muovono.
            Box(Modifier.fillMaxWidth().heightIn(min = Tema.riga).then(sullaRiga).segna(meta, Tema.accento), contentAlignment = Alignment.BottomCenter) { Riga(casa, vista.riga, coperta = slitta.lato != 0) }
            if (dove == Dove.SOTTO) disegnoDelRiquadro()
            Row(Modifier.fillMaxWidth().then(sulleApp).padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.Top) {
                vista.quattro.forEachIndexed { posto, app -> Posto(casa, vista, posto, app, vie, volte, Modifier.weight(1f)) }
            }
        }
    }
}

/** Da che parte della riga andrebbe il riquadro lasciato adesso. */
private fun Modifier.segna(meta: Dove?, colore: Color) = drawWithContent {
    drawContent()
    val y = when (meta) { Dove.SOPRA -> 0f; Dove.SOTTO -> size.height; null -> return@drawWithContent }
    drawLine(colore, Offset(0f, y), Offset(size.width, y), 2.dp.toPx())
}

@Composable
private fun Posto(casa: StatoDellaCasa, vista: VistaDellaCasa, posto: Int, app: AppInstallata?, vie: List<CustomAccessibilityAction>, volte: Int, modifier: Modifier) {
    val (ricevente, sopra) = riceve { cosa ->
        val portata = cosa.origine as? AppInstallata
        if (portata != null) casa.lasciata(portata, posto) else casa.servizi.aree.riquadro?.lasciata(cosa, Dove.SOTTO)
    }
    val accesa = sopra && LocalAmbiente.current.cosa?.origine is AppInstallata
    val orlo = Modifier.border(2.dp, if (accesa) Tema.accento else Color.Transparent, RoundedCornerShape(Tema.raggio))
    if (app == null) return Spacer(modifier.then(ricevente).then(orlo).heightIn(min = 90.dp))
    val scorciatoie by produceState(emptyList<Scorciatoia>(), app, volte) { value = withContext(Dispatchers.IO) { casa.servizi.app.scorciatoie(app) } }
    val spostamenti = vista.quattro.mapIndexedNotNull { i, altra ->
        if (i == posto) null else CustomAccessibilityAction(altra?.let { "Scambia con ${it.nome}" } ?: "Sposta al posto ${i + 1}") { casa.lasciata(app, i); true }
    }
    Box(modifier.then(ricevente).then(orlo), contentAlignment = Alignment.TopCenter) {
        IconaColNome(
            app.nome,
            Icone.immagine(app.icona, app.spenta),
            Modifier.fillMaxWidth().semantics { customActions = vie + spostamenti },
            casa.menu(app, posto, inCasa = true, vista.ferme, vista.escluse, scorciatoie),
        ) { casa.apri(app) }
    }
}

/** La più lunga ci sta intera coi caratteri al doppio su uno schermo stretto: sopra c'è solo lo sfondo, e cresce verso l'alto. */
private const val RIGHE_DELLA_RIGA = 8

/** [coperta]: ci sta sopra un altro piano, e lì il bordo torna all'«indietro» di Android. */
@Composable
private fun Riga(casa: StatoDellaCasa, adesso: NellaRiga?, coperta: Boolean) {
    val ambito = casa.servizi.ambito
    // Finché il dito è lì sopra il testo non cambia: il tocco fa la cosa che si è letta.
    var tenuta by remember { mutableStateOf(false) }
    val ultima = remember { arrayOf(adesso) }
    if (!tenuta) ultima[0] = adesso
    val attuale by rememberUpdatedState(adesso)
    Crossfade(ultima[0], label = "riga") { voce ->
        if (voce == null) return@Crossfade Spacer(Modifier.fillMaxWidth())
        RigaDiTesto(
            voce.testo,
            (if (coperta) Modifier else Modifier.systemGestureExclusion()).semantics { liveRegion = LiveRegionMode.Polite }.pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    tenuta = attuale != null
                    try {
                        do { val dita = awaitPointerEvent(PointerEventPass.Final).changes } while (dita.any { it.pressed })
                    } finally {
                        tenuta = false
                    }
                }
            },
            evidenza = voce.proposta?.evidenza,
            menu = voce.proposta?.let { p -> p.menu ?: Menu(p.testo, p.perche, listOf(VoceDiMenu("Non dirmelo più") { ambito.launch { casa.riga.maiPiu(p) } })) },
            righe = RIGHE_DELLA_RIGA,
            alVia = { ambito.launch { casa.riga.mandaVia(voce) } },
        ) { ambito.launch { voce.alTocco?.invoke() ?: casa.riga.zittisci() } }
    }
}

/** L'elenco di tutte le app. Si prepara appena la casa è ferma, e aspetta sotto lo schermo: il primo «su» lo trova pronto. */
@Composable
private fun SopraLaCasa(casa: StatoDellaCasa, vista: VistaDellaCasa, slitta: Slitta, portata: Boolean, volte: Int) {
    var pronto by remember { mutableStateOf(slitta.lato == 1) }
    LaunchedEffect(Unit) { delay(500); pronto = true }
    val elenco by produceState<Elenco?>(null, vista.tutte) { value = vista.tutte?.let { withContext(Dispatchers.Default) { inOrdine(it) } } }
    val lista = rememberLazyListState()
    val chiuso = slitta.chiusa || slitta.filoInVista
    // Riaperto, ricomincia dalla A; tornando da «Informazioni» invece non si era mai chiuso.
    LaunchedEffect(chiuso) { if (chiuso) lista.scrollToItem(0) }
    val tutte = elenco ?: return
    if (!pronto && chiuso) return
    Box(
        Modifier.fillMaxSize().then(if (slitta.lato != 1) Modifier.clearAndSetSemantics {} else Modifier)
            .graphicsLayer { translationY = if (slitta.posizione < 0) slitta.altezza else scostamento(slitta); alpha = if (portata) 0f else 1f }
            .copreIlTocco(),
    ) {
        TutteLeApp(
            tutte, lista,
            menu = { app, scorciatoie ->
                casa.menu(app, vista.quattro.indexOfFirst { it?.chiave == app.chiave }.takeIf { it >= 0 }, inCasa = false, vista.ferme, vista.escluse, scorciatoie)
            },
            scorciatoie = { withContext(Dispatchers.IO) { casa.servizi.app.scorciatoie(it) } },
        ) { casa.apri(it) }
    }
}
