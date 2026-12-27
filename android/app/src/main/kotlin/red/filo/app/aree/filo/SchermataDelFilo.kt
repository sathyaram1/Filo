package red.filo.app.aree.filo

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.Cercata
import red.filo.app.comune.componenti.LocalCercata
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Tratto
import red.filo.app.comune.paroleDi

/**
 * Dove si guarda, e quale pezzo del filo serve per guardarci. La vista si muove in tre casi soli: la muove il dito, si è in
 * fondo e arriva qualcosa, o si chiede di andare in un punto.
 */
@Stable
internal class Lettura(ancora: Long?, salto: Long?) {
    val lista = LazyListState()

    /** L'evento attorno a cui si legge. Nullo: si sta su adesso. */
    var ancora by mutableStateOf(ancora)

    /** L'evento a cui portare, finché non ci si è arrivati. */
    var salto by mutableStateOf(salto)
    var tratto by mutableStateOf<Tratto?>(null)

    /** Si è in fondo: ciò che arriva si vede. [daTenere] non esce dall'alto: una risposta lunga si legge dall'inizio. */
    var segue by mutableStateOf(ancora == null)
    var daTenere by mutableStateOf<Long?>(null)
    var richieste by mutableIntStateOf(0)
    var arrivata by mutableStateOf(false)

    private var ultimoVisto: Long? = null
    private val inArrivo = HashSet<Long>()

    val inFondo get() = !lista.canScrollForward && tratto?.finoAllaFine == true

    /** L'ultima cosa del filo non è sullo schermo. */
    val lontano by derivedStateOf {
        val info = lista.layoutInfo
        info.totalItemsCount > 0 && (tratto?.finoAllaFine != true || (info.visibleItemsInfo.lastOrNull()?.index ?: 0) < info.totalItemsCount - 1)
    }

    fun vaiAdAdesso(eventi: List<Evento>, su: Long? = puntoDiAdesso(eventi)) {
        ancora = null
        salto = null
        segue = true
        daTenere = su
        arrivata = false
        richieste++
    }

    fun vaiA(evento: Long) {
        ancora = evento
        salto = evento
        segue = false
        richieste++
    }

    /** Da chiamare prima di mostrarli: «si era in fondo» si sa solo finché la lista è quella di prima. */
    fun arrivano(pezzo: Tratto) {
        // Di un pezzo in mezzo al filo l'ultimo evento non è l'ultimo arrivato: ciò che viene dopo sembrerebbe nuovo.
        if (!pezzo.finoAllaFine) return
        val eventi = pezzo.eventi
        val prima = ultimoVisto
        ultimoVisto = maxOf(prima ?: 0, eventi.maxOfOrNull { it.id } ?: 0)
        val completate = eventi.filter { e ->
            val risposta = e.cosa as? CosaNelFilo.Risposta ?: return@filter false
            if (!risposta.finita) { inArrivo += e.id; false } else (inArrivo.remove(e.id) || prima != null && e.id > prima) && risposta.errore == null
        }
        if (prima == null) return
        // In coda: le notifiche di ieri, ritrovate adesso, vanno al loro posto e non riportano indietro chi sta su adesso.
        val nuovi = eventi.takeLastWhile { it.id > prima }
        val domanda = nuovi.lastOrNull { it.cosa is CosaNelFilo.Domanda }
        if (domanda != null) vaiAdAdesso(eventi, domanda.id)
        else if (nuovi.isNotEmpty() && segue && inFondo && !aspettaRisposta(eventi, prima)) daTenere = if (prima == 0L) puntoDiAdesso(eventi) else nuovi.first().id
        if (completate.isNotEmpty() && lontano) arrivata = true
    }

    private fun aspettaRisposta(eventi: List<Evento>, fino: Long): Boolean {
        val dopo = eventi.dropWhile { it.id != daTenere }.filter { it.id <= fino }
        return dopo.firstOrNull()?.cosa is CosaNelFilo.Domanda && dopo.none { (it.cosa as? CosaNelFilo.Risposta)?.finita == true }
    }

    /** Il dito, o la spinta che ha dato, si è fermato. */
    fun fermata() {
        segue = inFondo
        if (!segue) return
        ancora = null
        arrivata = false
        val punto = tratto?.let { puntoDiAdesso(it.eventi) }
        // Se è già uscito dall'alto non lo si riporta giù.
        daTenere = punto.takeIf { lista.layoutInfo.visibleItemsInfo.any { it.key == punto && it.offset >= 0 } }
    }

    /** Si legge altrove: il pezzo segue l'occhio prima che si arrivi al suo bordo. Più di [PASSO] posti in un colpo, la lista perderebbe il segno. */
    fun seguiLOcchio() {
        val pezzo = tratto ?: return
        if (segue || salto != null) return
        val visibili = lista.layoutInfo.visibleItemsInfo
        val prima = visibili.firstOrNull() ?: return
        val serve = ancora == null || prima.index < BORDO && !pezzo.dallInizio || visibili.last().index > lista.layoutInfo.totalItemsCount - BORDO && !pezzo.finoAllaFine
        if (serve) ancora = prima.key as Long
    }

    companion object {
        private const val BORDO = PASSO / 2

        /** Girato il telefono si rilegge lo stesso pezzo e si torna allo stesso punto. */
        val Ricordata = Saver<Lettura, List<Any?>>(
            save = { with(it) { listOf(ancora, salto, lista.firstVisibleItemIndex, lista.firstVisibleItemScrollOffset) } },
            restore = { (ancora, salto, indice, strada) -> Lettura(ancora as Long?, salto as Long?).also { it.lista.requestScrollToItem(indice as Int, strada as Int) } },
        )
    }
}

/** [argomento]: vedi [Navigazione.FILO]. */
@Composable
internal fun SchermataDelFilo(servizi: Servizi, stato: StatoDelFilo, argomento: String?) {
    val evento = argomento?.substringBefore(' ')?.toLongOrNull()
    val cercate = remember(argomento) { paroleDi(argomento?.substringAfter(' ', "").orEmpty()) }
    val lettura = rememberSaveable(saver = Lettura.Ricordata) { Lettura(evento, evento) }
    var arrivo by remember { mutableStateOf(lettura.salto) }
    var arrivi by remember { mutableIntStateOf(0) }
    var mancante by rememberSaveable { mutableStateOf(false) }
    var rotto by remember { mutableStateOf(false) }
    var prova by remember { mutableIntStateOf(0) }

    if (lettura.tratto == null && lettura.ancora == null) stato.pronto.value?.let {
        lettura.arrivano(it)
        lettura.daTenere =puntoDiAdesso(it.eventi)
        lettura.tratto = it
    }
    LaunchedEffect(lettura.ancora, prova) {
        val ancora = lettura.ancora
        servizi.filo.intorno(ancora, PASSO, PASSO).flowOn(Dispatchers.Default).catch { rotto = true }.collect { nuovo ->
            rotto = false
            lettura.arrivano(nuovo)
            if (lettura.segue && lettura.daTenere == null && lettura.tratto == null) lettura.daTenere = puntoDiAdesso(nuovo.eventi)
            if (ancora != null && ancora == lettura.salto) mancante = nuovo.eventi.none { it.id == ancora }
            lettura.tratto = nuovo.riusando(lettura.tratto)
            stato.ritrovate(nuovo.eventi)
        }
    }
    // Chi legge giugno non vede arrivare niente nel suo pezzo: la domanda nuova e la risposta pronta si sanno da qui.
    LaunchedEffect(Unit) { stato.pronto.filterNotNull().collect { lettura.arrivano(it) } }
    // Richiesto di nuovo mentre è già davanti: un altro tocco sulla stessa notifica, una domanda mandata.
    LaunchedEffect(Unit) {
        servizi.navigazione.mosse.drop(1).collect {
            if (servizi.navigazione.pila.value.last() != Navigazione.Posto(Navigazione.FILO, argomento)) return@collect
            if (evento == null) lettura.vaiAdAdesso(stato.pronto.value?.eventi.orEmpty()) else { lettura.vaiA(evento); arrivo = evento; arrivi++ }
        }
    }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomStart) {
        val tratto = lettura.tratto
        if (tratto == null) {
            if (rotto) RigaConComando("Non riesco ad aprire il filo", "Riprova") { prova++ }
            return@Box
        }
        val tolte = stato.tolte.toMap()
        val voci = remember(tratto, tolte, mancante) { voci(tratto, tolte, evento.takeIf { mancante }) }
        if (voci.isEmpty()) {
            BasicText("Qui resta quello che chiedi e quello che faccio", Modifier.padding(Tema.margine), style = Tema.testoTenue)
            return@Box
        }
        val velo = remember { Animatable(0f) }
        LaunchedEffect(arrivo, arrivi) {
            if (arrivo == null) return@LaunchedEffect
            velo.snapTo(Tema.VELO_ACCESO)
            delay(1_200)
            velo.animateTo(0f, tween(600))
        }
        val cercata = remember(arrivi) { if (cercate.isEmpty()) null else Cercata(cercate) { velo.value } }
        Elenco(servizi, stato, lettura, voci, arrivo, cercata) { velo.value }
        if (lettura.lontano) {
            RigaConComando(null, if (lettura.arrivata) "È arrivata una risposta" else "Torna ad adesso", Modifier.background(Tema.sfondo)) {
                lettura.vaiAdAdesso(stato.pronto.value?.eventi.orEmpty())
            }
        }
    }
}

@Composable
private fun Elenco(servizi: Servizi, stato: StatoDelFilo, lettura: Lettura, voci: List<Voce>, arrivo: Long?, cercata: Cercata?, velo: () -> Float) {
    val lista = lettura.lista
    val oggi by oggi()
    // Chi manda le domande dice da sé cosa aspettano: una a cui sta rispondendo è ancora fra le frasi ferme per la rete.
    val domande = servizi.aree.domande
    val stati by remember(servizi) { (domande?.stati ?: flowOf(emptyMap())).catch { emit(emptyMap()) } }.collectAsState(emptyMap())
    val ferme by remember(servizi) {
        if (domande != null) flowOf(emptyMap())
        else servizi.archivio.frasi().tutte().map { frasi -> frasi.associate { it.evento to it.perche } }.catch { emit(emptyMap()) }
    }.collectAsState(emptyMap<Long?, ErroreModello>())
    val attese = remember(ferme, stati) { ferme + stati.mapValues { it.value.testo } }
    val sopra = with(LocalDensity.current) { 96.dp.roundToPx() }

    // Prima che la lista si misuri: un istante dopo si vedrebbe il salto.
    val fatto = remember { Fatto() }
    SideEffect {
        val chiesto = lettura.richieste to lettura.daTenere
        val prima = fatto.voci
        val primaAttese = fatto.attese
        if (prima === voci && fatto.chiesto == chiesto && primaAttese == attese) return@SideEffect
        fatto.voci = voci
        fatto.chiesto = chiesto
        fatto.attese = attese
        val salto = lettura.salto
        if (salto != null) {
            val dove = voci.indexOfFirst { it.id == salto }
            if (dove >= 0) { lista.requestScrollToItem(dove, -sopra); lettura.salto = null }
        } else if (lettura.segue) {
            voci.indexOfFirst { it.id == lettura.daTenere }.takeIf { it >= 0 }?.let { lista.requestScrollToItem(it) }
        } else if (!lista.isScrollInProgress) {
            lista.tieniFermoCioCheSiLegge(voci) { chi ->
                val cosa = voci.find { it.id == chi }?.evento?.cosa
                val diPrima = prima.find { it.id == chi }?.evento?.cosa
                // Un'azione cambia perché la si è toccata: lì è lei che non si deve muovere sotto il dito.
                primaAttese[chi] != attese[chi] || cosa != null && diPrima != null && cosa != diPrima && cosa !is CosaNelFilo.Azione
            }
        }
    }
    LaunchedEffect(lettura) { snapshotFlow { lista.isScrollInProgress }.drop(1).collect { if (it) lettura.segue = false else lettura.fermata() } }
    LaunchedEffect(lettura) {
        snapshotFlow { Triple(lista.layoutInfo.visibleItemsInfo.map { it.index }, lettura.segue, lettura.tratto) }.collect { lettura.seguiLOcchio() }
    }
    LaunchedEffect(lettura) {
        // La tastiera che sale, o la barra che cresce, non coprono l'ultima cosa che si stava leggendo.
        var prima = 0 to false
        snapshotFlow { lista.layoutInfo.viewportSize.height to !lista.canScrollForward }.collect { adesso ->
            val (alta, fondo) = prima
            prima = adesso
            if (fondo && alta > adesso.first) lista.scrollBy((alta - adesso.first).toFloat())
        }
    }

    val accento = Tema.accento
    val ambito = rememberCoroutineScope()
    val scoperta = with(LocalDensity.current) { 160.dp.roundToPx() }
    LazyColumn(
        Modifier.fillMaxSize().siFermaColDito(lettura),
        state = lista,
        contentPadding = PaddingValues(vertical = 8.dp),
        verticalArrangement = Arrangement.Bottom,
    ) {
        items(voci, key = { it.id }, contentType = { it.evento?.cosa?.javaClass }) { voce ->
            val prima = remember { Misurata() }
            val sua = if (voce.id == arrivo) voce.evento?.let { cercata?.dentro(it.cosa) } else null
            Box(
                Modifier
                    // Trovata la parola, il velo sta su quella: su tutto un messaggio lungo non direbbe dov'è.
                    .drawBehind { if (voce.id == arrivo && sua?.mostrata != true && velo() > 0f) drawRect(accento, alpha = velo()) }
                    .onSizeChanged {
                        // Aperta dal fondo dello schermo si aprirebbe sotto la barra: si alza quel tanto che la fa vedere. Solo se
                        // l'ha aperta il dito: un gruppo che si riempie mentre si legge non sposta niente.
                        val siApre = voce.evento?.cosa.let { cosa -> cosa is CosaNelFilo.Gruppo || cosa is CosaNelFilo.Azione }
                        if (siApre && prima.evento == voce.evento && prima.alta in 1 until it.height && !lista.isScrollInProgress) {
                            val fino = minOf(it.height, prima.alta + scoperta)
                            ambito.launch { lista.mostra(voce.id, fino) }
                        }
                        prima.alta = it.height
                        prima.evento = voce.evento
                    },
            ) {
                CompositionLocalProvider(LocalCercata provides sua) {
                    VoceDelFilo(voce, oggi, stato, servizi.aree.azioni, ferme[voce.id], voce.id == arrivo, stati[voce.id])
                }
            }
        }
    }
}

/** L'ultima volta che si è deciso dove deve stare la vista: con cosa davanti, e per quale richiesta. */
private class Fatto(var voci: List<Voce> = emptyList(), var chiesto: Any? = null, var attese: Map<Long?, Any?> = emptyMap())

/**
 * Una voce che cresce da sé sopra ciò che si legge, come un gruppo che si riempie, lo spingerebbe giù: la lista tiene ferma
 * la prima voce visibile. Si legge ciò che sta a metà dello schermo; se è la stessa che cresce, non c'è niente da fare.
 */
private fun LazyListState.tieniFermoCioCheSiLegge(voci: List<Voce>, cresciuta: (Long) -> Boolean) {
    val info = layoutInfo
    val letta = info.visibleItemsInfo.lastOrNull { it.offset <= (info.viewportStartOffset + info.viewportEndOffset) / 2 } ?: return
    if (info.visibleItemsInfo.none { it.index < letta.index && cresciuta(it.key as Long) }) return
    voci.indexOfFirst { it.id == letta.key }.takeIf { it >= 0 }?.let { requestScrollToItem(it, -letta.offset) }
}

/** Quanto era alta una voce, e com'era il suo evento. */
private class Misurata(var alta: Int = 0, var evento: Evento? = null)

private suspend fun LazyListState.mostra(chi: Long, altezza: Int) {
    val info = layoutInfo
    val qui = info.visibleItemsInfo.find { it.key == chi } ?: return
    val manca = qui.offset + altezza - (info.viewportEndOffset - info.afterContentPadding)
    if (manca > 0) animateScrollBy(manca.toFloat())
}

/** Un dito appoggiato mentre una risposta scorre la ferma lì, anche senza trascinare. */
private fun Modifier.siFermaColDito(lettura: Lettura) = pointerInput(lettura) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        val seguiva = lettura.segue
        lettura.segue = false
        do { val cambi = awaitPointerEvent(PointerEventPass.Final).changes } while (cambi.any { it.pressed && !it.changedToUp() })
        if (seguiva && !lettura.lista.isScrollInProgress) lettura.segue = lettura.inFondo
    }
}

@Composable
private fun oggi() = produceState<LocalDate>(LocalDate.now()) {
    while (true) {
        delay(Duration.between(LocalDateTime.now(), LocalDate.now().plusDays(1).atStartOfDay()).toMillis() + 1_000)
        value = LocalDate.now()
    }
}
