package red.filo.app.aree.browser

import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.pm.ActivityInfo
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.testoDaCopiare
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.LuogoDellaBarra
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.segui

/** Una pagina a tutto schermo, con la barra sotto. [chiave]: [Pagina.chiave]. */
@Composable
internal fun SchermataPagina(pezzi: Browser.Pezzi, chiave: String) {
    val pagine = pezzi.pagine
    val aperte by pagine.aperte.collectAsState()
    val pagina = aperte[chiave]
    val vita = LocalLifecycleOwner.current.lifecycle
    if (pagina == null) {
        // Può essersi richiusa mentre lo schermo era spento: si riapre quando c'è di nuovo chi la guarda.
        LaunchedEffect(chiave) {
            vita.repeatOnLifecycle(Lifecycle.State.STARTED) {
                val cima = pagine.servizi.navigazione.pila.value.last()
                if (pagine.ritrova(chiave) == null && cima == pagine.servizi.navigazione.pila.value.last() && cima.argomento == chiave) pagine.servizi.navigazione.indietro()
            }
        }
        return
    }
    key(pagina) { if (pagina.incognito) InIncognito(pagine, pagina) { Dentro(pezzi, pagina) } else Dentro(pezzi, pagina) }
}

@Composable
private fun Dentro(pezzi: Browser.Pezzi, pagina: Pagina) {
    val pagine = pezzi.pagine
    val servizi = pagine.servizi
    val bozza = pagina.bozza
    val risultati = servizi.aree.risultati.takeIf { !pagina.incognito }
    val attivita = LocalActivity.current
    val ambiente = LocalAmbiente.current
    val gestoreFuoco = LocalFocusManager.current
    val fuoco = remember { FocusRequester() }
    val come by pagina.come.collectAsState()
    val vista by pagina.vista.collectAsState()
    val avvisi by pagina.avvisi.collectAsState()
    val scarichi by pagine.scarichi.avvisi(pagina.incognito).collectAsState()
    val risposta by pagina.risposta.collectAsState()
    val intero by pagina.schermoIntero.collectAsState()
    val tolta by pagine.tolta.collectAsState()
    var scrive by remember { mutableStateOf(false) }
    var cercando by remember { mutableStateOf<Bozza?>(null) }
    var tirata by remember { mutableFloatStateOf(0f) }
    val posto = remember { arrayOf(Rect.Zero, Rect.Zero) }
    val righeSue = remember { RigheInIncognito(pagina, pezzi.mosse) { pezzi.sullaPagina.chiedi(pagina, bozza) } }

    fun nonCercare() { cercando = null; pagina.cerca(null) }
    fun chiudiLaRisposta() { pagina.chiudiLaRisposta(); pagina.cerca(null) }
    fun indietro() {
        when {
            intero != null -> pagina.allarga(null)
            risposta != null -> chiudiLaRisposta()
            cercando != null -> nonCercare()
            pagina.indietro() -> pagina.toccata()
            pagina.incognito -> pagina.ambito.launch {
                if (!pagina.aMeta || pagina.domanda("chiudi", "Chiudo l'incognito? Ciò che hai scritto si perde", listOf("Chiudi", "Resta")) == 0) pagine.esci(pagina)
            }
            // Senza indirizzo non si ritroverebbe: lasciata lì terrebbe solo memoria.
            !eWeb(pagina.indirizzo) -> pagine.esci(pagina)
            else -> servizi.navigazione.indietro()
        }
    }
    // Prima di ciò che le sta sopra: i risultati e il menu si chiudono per primi.
    BackHandler(onBack = ::indietro)

    val dito = remember(ambiente) { SottoIlDitoInMano(pagina, ambiente, bozza) { posto[0].topLeft } }
    val schermo = remember(dito) {
        object : Schermo {
            override fun tira(quanto: Float) { tirata = quanto }
            override fun premutoALungo(cosa: SottoIlDito, x: Float, y: Float) = dito.premuto(cosa, x, y)
            override fun trascina(x: Float, y: Float) = dito.trascina(x, y)
            override fun lascia(riuscito: Boolean) = dito.lascia(riuscito)
            override fun chiediDelTesto(testo: String) {
                pagina.ambito.launch { bozza.allega(Allegato.Testo(withContext(Dispatchers.Default) { pagine.copertura.senzaSegreti(testo) })) }
            }
            override fun cercaQui() { cercando = Bozza().also { it.apriLaTastiera() } }
            override fun apriMenu(menu: Menu) = ambiente.apri(menu, posto[1])
            override fun chiudiLIncognito() = pagine.chiudiLIncognito()
        }
    }
    val lancia = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { pagine.allegati.arrivati(it.resultCode, it.data) }
    LifecycleStartEffect(schermo) {
        pagina.vieneDavanti(attivita ?: pagine.contesto)
        pagina.schermo = schermo
        pagine.allegati.lancia = { lancia.launch(it) }
        risultati?.sta(LuogoDellaBarra("Chiedi su questa pagina") { pezzi.sullaPagina.chiedi(pagina, bozza) })
        onStopOrDispose {
            pagina.vaDietro()
            risultati?.sta(null)
            if (pagina.incognito) pagine.lasciato(pagina, ancoraInFilo = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) || attivita?.isChangingConfigurations == true)
        }
    }
    if (risultati != null) {
        val chiuse by risultati.chiuse.collectAsState()
        val alPrimo = remember { chiuse }
        LaunchedEffect(chiuse) { if (chiuse != alPrimo) gestoreFuoco.clearFocus() }
    }

    // Scrivendo in un campo del sito la barra si fa sottile. Un attimo dopo: mandata una frase la tastiera sta solo scendendo.
    val tastiera = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    val laVuole by bozza.vuoleLaTastiera.collectAsState()
    val scriveNelSito = tastiera && !scrive && !laVuole && cercando == null
    var sottile by remember { mutableStateOf(false) }
    LaunchedEffect(scriveNelSito) { if (scriveNelSito) delay(300); sottile = scriveNelSito }

    val menu = pagina.menu(incolla(bozza))
    val invito = invito(come, pagina.incognito, quanteLettere())
    Box(Modifier.fillMaxSize()) {
        DisegnoPagina(
            come, pagina.incognito, { tirata },
            copre = if (!scrive || cercando != null) null else if (pagina.incognito) ({ righeSue.Disegno { gestoreFuoco.clearFocus() } }) else risultati?.let { { it.Righe(Modifier) } },
            appoggiati = { alPiu ->
                val trovati = come.trovati
                if (cercando != null && trovati != null) RigaDeiTrovati(trovati, Menu("«${trovati.parole}»", voci = listOf(VoceDiMenu("Precedente") { pagina.cercaAncora(false) }))) { pagina.cercaAncora(true) }
                val qui = risposta
                if (qui != null && !scrive) {
                    RispostaSulPosto(
                        qui, alPiu, menuDellaRisposta(pagina, qui, ::chiudiLaRisposta), ::chiudiLaRisposta, { pezzi.sullaPagina.mostraDove(pagina) },
                        alAnnulla = { id -> servizi.ambito.launch { servizi.filo.annulla(id) } },
                    ) { id, seguito -> servizi.ambito.launch { servizi.segui(id, seguito) } }
                }
                val avviso = avvisi.firstOrNull() ?: rimetti(pagine).takeIf { tolta != null && !pagina.incognito } ?: scarichi.firstOrNull()
                if (avviso != null) key(avviso.chi) { RigaDellAvviso(avviso, alPiu) { pagina.togli(avviso.chi); avviso.alVia() } }
            },
            barra = {
                Box(Modifier.onGloballyPositioned { posto[1] = it.boundsInRoot() }) {
                    val cerca = cercando
                    val margini = Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp)
                    when {
                        cerca != null -> {
                            val parole by cerca.contenuto.collectAsState()
                            LaunchedEffect(parole.testo) { delay(150); pagina.cerca(parole.testo) }
                            Barra(cerca, { pagina.cercaAncora(true) }, margini, invito = "Cerca nella pagina")
                        }
                        sottile -> BarraSottile(invito, menu) { bozza.apriLaTastiera() }
                        else -> Barra(
                            bozza, { if (risultati != null) risultati.invio() else { gestoreFuoco.clearFocus(); righeSue.invio() } }, margini, menu,
                            alFuoco = { scrive = it; risultati?.fuoco(it) }, fuoco = fuoco, invito = invito,
                        )
                    }
                }
            },
        ) {
            Box(Modifier.fillMaxSize().onGloballyPositioned { posto[0] = it.boundsInRoot() }) {
                vista?.let { Ospita(it) }
                come.errore?.let { PaginaCheManca(it, Rimedi(pagina::ricarica, { parole -> pagina.vai(cercaSulWeb(parole)) }, ::indietro, pagina::accetta)) }
            }
        }
        intero?.let { ATuttoSchermo(it, come.diChiE) }
    }
}

/** La vista del sito vive più di chi la mostra: qui si attacca, e chi la prende dopo la stacca da qui. */
@Composable
private fun Ospita(vista: View, modifier: Modifier = Modifier) = key(vista) {
    AndroidView(
        { contesto ->
            FrameLayout(contesto).apply {
                (vista.parent as? ViewGroup)?.removeView(vista)
                addView(vista, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
            }
        },
        modifier.fillMaxSize(), onRelease = { it.removeAllViews() },
    )
}

/** Un sito a tutto schermo potrebbe disegnare una barra falsa: per un momento si legge di chi è, e come se ne esce. */
@Composable
private fun ATuttoSchermo(intero: SchermoIntero, sito: String) {
    val attivita = LocalActivity.current
    DisposableEffect(attivita) {
        val finestra = attivita?.window ?: return@DisposableEffect onDispose {}
        val barre = WindowCompat.getInsetsController(finestra, finestra.decorView)
        val prima = attivita.requestedOrientation
        barre.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        barre.hide(WindowInsetsCompat.Type.systemBars())
        attivita.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_FULL_USER
        onDispose {
            barre.show(WindowInsetsCompat.Type.systemBars())
            attivita.requestedOrientation = prima
        }
    }
    var dice by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { delay(4_000); dice = false }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        Ospita(intero.vista)
        if (dice) Box(Modifier.align(Alignment.TopCenter).safeDrawingPadding().background(Tema.sfondo)) { RigaDiTesto("Schermo intero · $sito · Indietro per uscire", intera = true, alTocco = null) }
    }
}

private fun rimetti(pagine: Pagine) = Avviso("tolta", Avviso.Ordine.AVVISO, "Pagina tolta · Rimetti", alVia = { pagine.tolta.value = null }) { pagine.rimetti() }

private fun menuDellaRisposta(pagina: Pagina, qui: Qui, chiudi: () -> Unit): Menu? {
    val testo = testoDaCopiare(qui.risposta?.testo?.takeIf { it.isNotBlank() } ?: return null)
    val evento = qui.eventi.last { it.cosa == qui.risposta }
    val pagine = pagina.pagine
    return Menu(
        sitoDi(pagina.indirizzo).let { if (it.isEmpty()) pagina.come.value.diChiE else "Da $it" }, null,
        listOf(VoceDiMenu("Copia") { pagine.copia(testo, segreto = pagina.incognito) }, VoceDiMenu("Condividi") { pagine.condividi(testo) }),
        CosaTrascinabile(testo.lineSequence().first { it.isNotBlank() }, Allegato.Testo(testo)),
        if (pagina.incognito) emptyList() else listOf(VoceDiMenu("Togli dal filo") { chiudi(); pagine.servizi.ambito.launch { pagine.servizi.filo.togli(evento.id) } }),
    )
}

/** Mette nella barra il testo copiato. Nullo se non ce n'è: Android lo lascia sapere solo a chi è davanti. */
@Composable
private fun incolla(bozza: Bozza): (() -> Unit)? {
    val attivita = LocalActivity.current
    if (LocalInspectionMode.current || attivita == null) return null
    val appunti = remember { attivita.getSystemService(ClipboardManager::class.java) }
    val davanti = LocalWindowInfo.current.isWindowFocused
    var copiato by remember { mutableStateOf(false) }
    fun guarda() { copiato = runCatching { appunti.primaryClipDescription?.hasMimeType("text/*") }.getOrNull() == true || appunti.primaryClipDescription?.hasMimeType(ClipDescription.MIMETYPE_TEXT_URILIST) == true }
    DisposableEffect(davanti) {
        val ascolto = ClipboardManager.OnPrimaryClipChangedListener { guarda() }
        guarda()
        appunti.addPrimaryClipChangedListener(ascolto)
        onDispose { appunti.removePrimaryClipChangedListener(ascolto) }
    }
    if (!copiato) return null
    return {
        val testo = runCatching { appunti.primaryClip?.getItemAt(0)?.coerceToText(attivita)?.toString()?.trim() }.getOrNull()
        if (!testo.isNullOrEmpty()) { bozza.scrivi(testo); bozza.apriLaTastiera() }
    }
}

/** Quante lettere stanno sulla barra: oltre, il nome del sito si accorcia. */
@Composable
internal fun quanteLettere(): Int = with(LocalDensity.current) { ((LocalWindowInfo.current.containerSize.width.toDp() - 60.dp) / (Tema.testo.fontSize.toDp() * 0.56f)).toInt() }
