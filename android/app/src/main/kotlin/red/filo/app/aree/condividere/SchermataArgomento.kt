package red.filo.app.aree.condividere

import android.content.Intent
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.allegatiDaTesto
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.componenti.RigaDiTesto
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.premibile
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.inFrase
import red.filo.app.comune.contratti.nomeBreve
import red.filo.app.comune.contratti.quanto
import red.filo.app.comune.pesoInFrase

internal const val SCHERMATA_ARGOMENTO = "argomento"

/** Android ricorda dove si era dentro un pacchetto che non può superare il megabyte: un testo lungo resta qui. */
private val lunghi = ConcurrentHashMap<String, Allegato>()

internal fun inNavigazione(allegato: Allegato): String {
    val scritto = allegatiInTesto(listOf(allegato))
    return if (scritto.length < 20_000) scritto else "#${scritto.hashCode()}".also { lunghi[it] = allegato }
}

private fun daNavigazione(argomento: String?) =
    lunghi[argomento] ?: runCatching { allegatiDaTesto(argomento.orEmpty()).single() }.getOrNull()

/** Un argomento intero. Finché è nella barra si sceglie anche quali pagine leggere. */
@Composable
internal fun SchermataArgomento(servizi: Servizi, argomento: String?) {
    val aperto = remember(argomento) { daNavigazione(argomento) } ?: return LaunchedEffect(argomento) { servizi.navigazione.indietro() }
    val barra by servizi.bozza.contenuto.collectAsState()
    val stati by servizi.bozza.stati.collectAsState()
    val nellaBarra = barra.allegati.find { it.chi == aperto.chi }
    val argomenti = remember { Condividere.argomentiDi(servizi) }
    // Aperto mentre si copia: la foto, e quante pagine ha un file, arrivano dopo.
    val finite by argomenti.copieFinite.collectAsState()
    val allegato = nellaBarra ?: remember(aperto, finite) { argomenti.saputo(aperto) }
    val limiti = servizi.modello.limiti
    fun leggi(pagine: IntRange) = servizi.bozza.aggiorna(conLePagine((allegato as Allegato.File).copy(da = pagine.first, a = pagine.last), limiti))

    val sotto = listOfNotNull(
        allegato.quanto,
        (allegato as? Allegato.File)?.dimensione?.let(::pesoInFrase),
        "posizione tolta".takeIf { allegato is Allegato.Immagine && allegato.senzaPosizione },
    )
    val testa: @Composable () -> Unit = {
        Column(Modifier.fillMaxWidth().padding(Tema.margine)) {
            if (allegato !is Allegato.Testo) SelectionContainer { BasicText((allegato as? Allegato.Immagine)?.nome ?: allegato.nomeBreve, style = Tema.testo) }
            (sotto.joinToString(" · ").takeIf { it.isNotEmpty() })?.let { BasicText(it, style = Tema.testoTenue) }
            stati[allegato.chi]?.let { BasicText(it.frase, style = Tema.testoTenue.copy(color = Tema.accento)) }
            if (allegato is Allegato.File && allegato.unaVolta && !argomenti.copia(allegato.chi).exists()) BasicText("Il testo valeva per quella domanda: finita la risposta l'ho cancellato.", style = Tema.testoTenue)
        }
    }
    when (allegato) {
        is Allegato.Testo -> Elenco(testa) {
            val pezzi = allegato.testo.lines().flatMap { it.chunked(LETTERE_PER_PAGINA).ifEmpty { listOf("") } }
            items(pezzi.size) { Scritto(pezzi[it]) }
        }
        is Allegato.Link -> Elenco(testa) {
            item {
                RigaDiTesto(allegato.indirizzo, menu = Menu(allegato.indirizzo, voci = argomenti.voci(allegato).filter { it.testo != "Togli dal filo" })) {
                    runCatching { servizi.contesto.startActivity(Intent(Intent.ACTION_VIEW, allegato.indirizzo.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                }
            }
        }
        is Allegato.Immagine -> {
            val file = argomenti.copia(allegato.chi)
            val strisce = remember(allegato, finite) { strisceDi(file, limiti).size }
            if (strisce > 1) Elenco(testa) { items(strisce) { StrisciaDellaFoto(file, it, strisce) } }
            else Column(Modifier.fillMaxSize()) {
                testa()
                key(file) { Foto(file, finite, Modifier.weight(1f)) }
            }
        }
        is Allegato.File -> {
            val tutte = allegato.pagine ?: 0
            val lette = (allegato.da ?: 1)..(allegato.a ?: tutte)
            val pezzi = intervalli(allegato, limiti).ifEmpty { listOf(1..tutte).takeIf { lette != 1..tutte }.orEmpty() }
            val vociDi: (Int) -> Menu? = { p ->
                Menu(
                    "Pagina $p",
                    voci = listOf(
                        VoceDiMenu("Leggi da qui") { leggi(p..if (p <= lette.last) lette.last else tutte) },
                        VoceDiMenu("Leggi fino a qui") { leggi(maxOf(if (p >= lette.first) lette.first else 1, p - pagineAllaVolta(allegato, limiti) + 1)..p) },
                    ),
                ).takeIf { nellaBarra != null && tutte > 1 }
            }
            val file = argomenti.copia(allegato.chi)
            val testo by produceState<PagineDiTesto?>(null, file, allegato.dimensione) {
                if (allegato.tipo != PDF) value = withContext(Dispatchers.IO) { runCatching { PagineDiTesto(file) }.getOrNull() }
            }
            Elenco(testa) {
                if (nellaBarra != null) {
                    items(pezzi.size) { i -> RigaDiTesto(if (pezzi[i] == 1..tutte) "Tutte le pagine" else pezzi[i].inFrase(), accesa = pezzi[i] == lette) { leggi(pezzi[i]) } }
                }
                if (allegato.tipo == PDF) pagineDelPdf(file, tutte, vociDi) else testo?.let { pagineDelTesto(it) }
            }
        }
    }
}

@Composable
private fun Elenco(testa: @Composable () -> Unit, righe: LazyListScope.() -> Unit) = LazyColumn(Modifier.fillMaxSize()) {
    item { testa() }
    righe()
}

@Composable
private fun Scritto(testo: String) = SelectionContainer { BasicText(testo, Modifier.fillMaxWidth().padding(horizontal = Tema.margine), style = Tema.testo) }

/** Qui la pressione lunga sceglie il testo, da copiare: le pagine si cambiano dalle righe in cima. */
private fun LazyListScope.pagineDelTesto(pagine: PagineDiTesto) = items(pagine.quante) { i ->
    val testo by produceState("", pagine, i) { value = withContext(Dispatchers.IO) { runCatching { pagine.testo(i + 1..i + 1) }.getOrDefault("") } }
    Scritto(testo)
}

private fun LazyListScope.pagineDelPdf(file: File, quante: Int, menu: (Int) -> Menu?) = items(quante) { i ->
    PaginaDelPdf(file, i + 1, menu(i + 1))
}

@Composable
private fun PaginaDelPdf(file: File, quale: Int, menu: Menu?) {
    var larga by remember { mutableStateOf(0) }
    val foglio by produceState<ImageBitmap?>(null, file, quale, larga) {
        if (larga > 0) {
            value = withContext(Dispatchers.IO) {
                runCatching { PagineDisegnate(file).use { it.disegna(quale) { l, a -> larga to (larga.toLong() * a / l).toInt() }.first.asImageBitmap() } }.getOrNull()
            }
        }
    }
    val modo = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp).onSizeChanged { larga = it.width }
        .aspectRatio(foglio?.let { it.width.toFloat() / it.height } ?: A4).background(Color.White).semantics { contentDescription = "Pagina $quale" }
    Box(if (menu != null) modo.premibile(menu) {} else modo) { foglio?.let { Image(it, contentDescription = null, Modifier.fillMaxSize()) } }
}

/** Una schermata lunga si scorre larga quanto lo schermo, com'era: intera nella finestra non si leggerebbe. */
@Composable
private fun StrisciaDellaFoto(file: File, quale: Int, quante: Int) {
    val striscia by produceState<ImageBitmap?>(null, file, quale) { value = withContext(Dispatchers.IO) { runCatching { parteDi(file, quale, quante).asImageBitmap() }.getOrNull() } }
    Box(Modifier.fillMaxWidth().aspectRatio(striscia?.let { it.width.toFloat() / it.height } ?: A4)) {
        striscia?.let { Image(it, "Foto, pezzo ${quale + 1} di $quante", Modifier.fillMaxSize()) }
    }
}

@Composable
private fun Foto(file: File, finite: Int, modifier: Modifier) {
    // La copia è già alla misura che serve al modello: sta in memoria intera.
    val foto by produceState<ImageBitmap?>(null, finite) { if (value == null) value = withContext(Dispatchers.IO) { BitmapFactory.decodeFile(file.path)?.asImageBitmap() } }
    var scala by remember { mutableFloatStateOf(1f) }
    var spinta by remember { mutableStateOf(Offset.Zero) }
    Box(
        modifier.fillMaxWidth().clipToBounds().pointerInput(Unit) {
            detectTransformGestures { centro, mossa, ingrandita, _ ->
                val prima = scala
                scala = (scala * ingrandita).coerceIn(1f, 8f)
                val meta = Offset(size.width / 2f, size.height / 2f)
                // Ciò che sta fra le dita resta fra le dita.
                val nuova = (spinta - (centro - meta)) * (scala / prima) + (centro - meta) + mossa
                val largo = Offset(size.width * (scala - 1) / 2, size.height * (scala - 1) / 2)
                spinta = Offset(nuova.x.coerceIn(-largo.x, largo.x), nuova.y.coerceIn(-largo.y, largo.y))
            }
        },
    ) {
        foto?.let { Image(it, "Foto", Modifier.fillMaxSize().graphicsLayer { scaleX = scala; scaleY = scala; translationX = spinta.x; translationY = spinta.y }) }
    }
}

private const val A4 = 1 / 1.414f
