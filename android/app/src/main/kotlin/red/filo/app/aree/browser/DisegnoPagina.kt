package red.filo.app.aree.browser

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.mandatorySystemGestures
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.ZoneId
import kotlin.math.roundToInt
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.premibile
import red.filo.app.comune.componenti.siMandaVia
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.inTesta

/**
 * La pagina e ciò che le sta attorno. [copre]: ciò che la nasconde, i risultati o l'elenco; [appoggiati] sta sul suo bordo
 * basso senza spostarla, o un tasto del sito scapperebbe da sotto il dito.
 */
@Composable
internal fun DisegnoPagina(
    come: Come,
    incognito: Boolean,
    tirata: () -> Float,
    copre: (@Composable () -> Unit)?,
    appoggiati: @Composable (alPiu: Dp) -> Unit,
    barra: @Composable () -> Unit,
    vista: @Composable () -> Unit,
) {
    // La striscia in fondo è dei gesti di Android: la barra ci sta sopra, come in casa.
    val bordi = WindowInsets.safeDrawing.union(WindowInsets.mandatorySystemGestures.only(WindowInsetsSides.Vertical))
    Column(Modifier.fillMaxSize().windowInsetsPadding(bordi.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().clipToBounds()) {
            val alPiu = maxHeight / 2
            vista()
            // Una finestra che il sito riempie da sé non dice mai di essere arrivata.
            if (!come.disegnata && come.errore == null && come.di.isEmpty()) StaArrivando(come, incognito)
            Tirata(tirata)
            if (copre != null) Box(Modifier.fillMaxSize().background(Tema.sfondo).pointerInput(Unit) {}, Alignment.BottomStart) { copre() }
            Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Tema.sfondo)) { appoggiati(alPiu) }
        }
        Column(Modifier.fillMaxWidth().background(if (incognito) Tema.accento.copy(alpha = Tema.VELO_ACCESO) else Tema.sfondo).windowInsetsPadding(bordi.only(WindowInsetsSides.Bottom))) {
            Avanzamento(come.quanto)
            barra()
        }
    }
}

/** Prima che il sito mostri qualcosa: il titolo che si ricordava, e di chi è. */
@Composable
private fun StaArrivando(come: Come, incognito: Boolean) = Box(Modifier.fillMaxSize().background(Tema.sfondo), Alignment.BottomStart) {
    when {
        come.indirizzo.isNotEmpty() -> Column(Modifier.padding(Tema.margine)) {
            if (come.titolo.isNotBlank()) BasicText(come.titolo, style = Tema.testo, maxLines = 3, overflow = TextOverflow.Ellipsis)
            BasicText(sitoDi(come.indirizzo), style = Tema.testoTenue)
        }
        incognito -> MessaggioDelFilo(CosaNelFilo.Nota(COSA_RESTA))
    }
}

/** Il segno che segue il dito: pieno, lasciandola si ricarica. */
@Composable
private fun Tirata(quanto: () -> Float) {
    val ora = quanto()
    if (ora <= 0f) return
    val colore = if (ora >= 1f) Tema.accento else Tema.coloreTenue
    Box(Modifier.fillMaxWidth(), Alignment.TopCenter) {
        Canvas(Modifier.offset { IntOffset(0, (ora * 24.dp.toPx()).roundToInt()) }.size(40.dp).background(Tema.pieno, CircleShape).padding(10.dp).semantics { contentDescription = "Lascia per ricaricare" }) {
            drawArc(colore, -90f, 330f * ora, false, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round))
        }
    }
}

/** Il suo posto c'è sempre: comparendo non sposta la pagina. */
@Composable
private fun Avanzamento(quanto: Float?) {
    val colore = Tema.accento
    Box(
        Modifier.fillMaxWidth().height(2.dp)
            .drawBehind { if (quanto != null) drawRect(colore, size = Size(size.width * quanto.coerceAtLeast(0.05f), size.height)) }
            .then(if (quanto == null) Modifier else Modifier.semantics { contentDescription = "Carica"; progressBarRangeInfo = ProgressBarRangeInfo(quanto, 0f..1f) }),
    )
}

/** Il sito vero, com'è sulla barra a riposo. Accorciato da sinistra: di chi è il sito lo dice la fine. */
internal fun invito(come: Come, incognito: Boolean, quante: Int): String {
    val suo = sitoDi(come.indirizzo)
    val sito = suo.ifEmpty { come.di }
    val stato = listOfNotNull("Incognito".takeIf { incognito }, "Non sicura".takeIf { !come.sicura && sito.isNotEmpty() }).joinToString("") { "$it · " }
    if (sito.isEmpty()) return (stato + come.diChiE).removeSuffix(" · ")
    val prima = if (suo.isEmpty()) stato + FINESTRA_DI else stato
    // Dove non ci sta accanto a ciò che lo precede va a capo, e ha una riga sua.
    val posto = (quante - prima.length).takeIf { it >= 16 } ?: quante
    return prima + if (sito.length <= posto) sito else "…" + sito.takeLast(posto - 1)
}

/** Con la tastiera aperta su un campo del sito: la barra si fa sottile, e il sito si legge ancora. */
@Composable
internal fun BarraSottile(testo: String, menu: Menu, alTocco: () -> Unit) = Box(
    Modifier.fillMaxWidth().premibile(menu, alTocco).semantics { contentDescription = "Scrivi a Filo, $testo" }.heightIn(min = 32.dp).padding(horizontal = 32.dp, vertical = 4.dp),
    Alignment.CenterStart,
) { BasicText(testo, style = Tema.testoTenue, maxLines = 3, overflow = TextOverflow.Ellipsis) }

/** La riga sopra la barra: un avviso, uno scaricamento, o una domanda con le sue risposte. Una lunga scorre: le risposte vengono dopo averla letta. */
@Composable
internal fun RigaDellAvviso(avviso: Avviso, alPiu: Dp = Dp.Unspecified, alVia: () -> Unit) {
    if (avviso.risposte.isEmpty()) return RigaDiTesto(avviso.testo, quanto = avviso.quanto, comando = avviso.alTocco != null, righe = 4, menu = avviso.menu, alVia = alVia, alTocco = avviso.alTocco)
    MessaggioDelFilo(
        CosaNelFilo.Nota(avviso.di.orEmpty().ifEmpty { "Filo" }), Modifier.heightIn(max = alPiu).siMandaVia(avviso, alVia = alVia).verticalScroll(rememberScrollState()),
        menu = avviso.menu, sotto = SottoIlMessaggio(avviso.testo, avviso.risposte),
    )
}

/** La risposta su ciò che si legge. Tirata giù dalla cima si chiude. */
@Composable
internal fun RispostaSulPosto(
    qui: Qui,
    alPiu: Dp,
    menu: Menu?,
    alVia: () -> Unit,
    alTocco: () -> Unit,
    alAnnulla: (Long) -> Unit = {},
    alSeguito: (Long, Seguito) -> Unit = { _, _ -> },
) {
    val soglia = with(LocalDensity.current) { 96.dp.toPx() }
    var giu by remember { mutableFloatStateOf(0f) }
    val via by rememberUpdatedState(alVia)
    val tira = remember(soglia) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (giu <= 0f || available.y >= 0f) return Offset.Zero
                val torna = maxOf(available.y, -giu)
                giu += torna
                return Offset(0f, torna)
            }

            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput || available.y <= 0f) return Offset.Zero
                giu += available.y
                return Offset(0f, available.y)
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                if (giu <= 0f) return Velocity.Zero
                if (giu > soglia) via() else giu = 0f
                return available
            }
        }
    }
    Column(Modifier.offset { IntOffset(0, giu.roundToInt()) }.fillMaxWidth().heightIn(max = alPiu).nestedScroll(tira).verticalScroll(rememberScrollState())) {
        val attesa = qui.attesa
        when {
            qui.eventi.isNotEmpty() -> qui.eventi.forEach { evento ->
                val risposta = evento.cosa as? CosaNelFilo.Risposta
                MessaggioDelFilo(
                    evento.cosa, menu = menu.takeIf { risposta != null }, sotto = qui.sotto[evento.id], alAnnulla = { alAnnulla(evento.id) }, alSeguito = { alSeguito(evento.id, it) },
                    alTocco = alTocco.takeIf { risposta != null && risposta.finita && risposta.testo.isNotBlank() },
                )
            }
            attesa != null -> MessaggioDelFilo(CosaNelFilo.Domanda(qui.chiesto), sotto = attesa)
            else -> MessaggioDelFilo(CosaNelFilo.Risposta("", finita = false))
        }
    }
}

/** «Cerca nella pagina»: dove si è arrivati. */
@Composable
internal fun RigaDeiTrovati(trovati: Trovati, menu: Menu, alTocco: () -> Unit) {
    if (trovati.parole.isBlank()) return
    if (trovati.quanti == 0) RigaDiTesto("Non c'è «${trovati.parole}»", alTocco = null)
    else RigaDiTesto("${trovati.quale + 1} di ${trovati.quanti}", comando = true, menu = menu, alTocco = alTocco)
}

/** Ciò che si può fare con un errore. */
internal class Rimedi(val riprova: () -> Unit, val cerca: (String) -> Unit, val indietro: () -> Unit, val loStesso: () -> Unit)

/** Una frase, e sotto l'azione da fare: vicino al pollice, dove sta la barra. */
@Composable
internal fun PaginaCheManca(errore: Errore, rimedi: Rimedi) {
    var spiega by rememberSaveable(errore::class) { mutableStateOf(false) }
    var legge by rememberSaveable(errore::class) { mutableStateOf(false) }
    val testo = (errore as? Errore.SenzaRete)?.testo
    Box(Modifier.fillMaxSize().background(Tema.sfondo), Alignment.BottomStart) {
        if (legge && testo != null) return@Box TestoDiAllora(testo, rimedi.riprova)
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
            BasicText(errore.frase(), Modifier.padding(horizontal = Tema.margine, vertical = 16.dp), style = Tema.testo)
            when (errore) {
                is Errore.NonEsiste -> {
                    val parole = paroleDelSito(errore.indirizzo)
                    RigaDiTesto("Cerca $parole", accesa = true) { rimedi.cerca(parole) }
                    RigaDiTesto("Riprova", comando = true, alTocco = rimedi.riprova)
                }
                is Errore.SenzaRete -> {
                    if (testo != null) RigaDiTesto("Leggi il testo di ${giorno(errore.quando)}", comando = true) { legge = true }
                    RigaDiTesto("Riprova", accesa = true, alTocco = rimedi.riprova)
                }
                Errore.NonRisponde, Errore.SiERotta -> RigaDiTesto("Riprova", accesa = true, alTocco = rimedi.riprova)
                is Errore.NonSicuro -> {
                    if (spiega) {
                        BasicText(if (errore.truffa) PERCHE_TRUFFA else PERCHE_CERTIFICATO, Modifier.padding(horizontal = Tema.margine, vertical = 8.dp), style = Tema.testoTenue)
                        RigaDiTesto("Apri lo stesso", comando = true, alTocco = rimedi.loStesso)
                    } else {
                        RigaDiTesto("Perché?", comando = true) { spiega = true }
                    }
                    RigaDiTesto("Torna indietro", accesa = true, alTocco = rimedi.indietro)
                }
            }
        }
    }
}

@Composable
private fun TestoDiAllora(testo: String, riprova: () -> Unit) = Column(Modifier.fillMaxSize()) {
    val paragrafi = remember(testo) { testo.split('\n').filter { it.isNotBlank() } }
    LazyColumn(Modifier.weight(1f).padding(horizontal = Tema.margine)) {
        items(paragrafi) { BasicText(it, Modifier.padding(vertical = 6.dp), style = Tema.testo) }
    }
    RigaDiTesto("Riprova", accesa = true, alTocco = riprova)
}

private fun giorno(quando: Long?): String {
    val g = Instant.ofEpochMilli(quando ?: return "prima").atZone(ZoneId.systemDefault()).toLocalDate()
    return g.inTesta().replaceFirstChar { it.lowercase() }
}

private const val PERCHE_CERTIFICATO = "Un sito prova chi è con un certificato. Quello di questo sito è scaduto, è di un altro sito, o non lo firma nessuno di cui il telefono si fida. Può essere una distrazione di chi lo gestisce, o qualcuno che si mette in mezzo per leggere ciò che scrivi."
private const val PERCHE_TRUFFA = "Google lo tiene nell'elenco dei siti che rubano password o installano programmi dannosi."
