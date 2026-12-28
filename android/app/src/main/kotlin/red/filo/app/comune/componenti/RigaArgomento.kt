package red.filo.app.comune.componenti

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.inFrase
import red.filo.app.comune.contratti.intervallo
import red.filo.app.comune.contratti.nomeBreve
import red.filo.app.comune.contratti.quanto

/** Gli argomenti sopra il testo della barra. Oltre tre si vedono i primi due e quanti altri ce ne sono. */
@Composable
internal fun ArgomentiInBarra(bozza: Bozza, allegati: List<Allegato>, modifier: Modifier = Modifier) {
    val stati by bozza.stati.collectAsState()
    val argomenti = LocalAmbiente.current.argomenti
    var tutti by rememberSaveable { mutableStateOf(false) }
    val visti = if (tutti || allegati.size <= MASSIMO_IN_BARRA) allegati else allegati.take(MASSIMO_IN_BARRA - 1)
    val altezza = ALTEZZA_IN_BARRA * LocalDensity.current.fontScale.coerceAtLeast(1f)
    Column(modifier.heightIn(max = altezza).verticalScroll(rememberScrollState()).padding(top = 4.dp)) {
        visti.forEach { allegato ->
            key(allegato.chi) {
                val stato = stati[allegato.chi]
                val togli = { bozza.togli(allegato) }
                val apri = { argomenti.apri(allegato) }
                val voci = listOfNotNull(
                    VoceDiMenu("Apri", apri).takeIf { stato == null || stato.siUsa },
                    VoceDiMenu("Togli", togli),
                    VoceDiMenu("Togli tutti") { bozza.togli(allegati) }.takeIf { allegati.size > 1 },
                )
                RigaArgomento(allegato, Modifier.siMandaVia(allegato.chi, "Togli", togli), stato, Menu(nomeIntero(allegato), voci = voci)) {
                    when {
                        stato == null || stato.siUsa -> apri()
                        stato.tipo == StatoArgomento.Tipo.ERRORE_CHE_PASSA -> argomenti.riprova(allegato)
                    }
                }
            }
        }
        val altri = allegati.size - visti.size
        if (altri > 0) {
            Box(
                Modifier.fillMaxWidth().premibile { tutti = true }.heightIn(min = Tema.polpastrello).padding(horizontal = LATO_IN_BARRA),
                contentAlignment = Alignment.CenterStart,
            ) { BasicText("altri $altri", style = Tema.testoComando.copy(fontSize = Tema.testoTenue.fontSize)) }
        }
    }
}

/** Gli argomenti di una domanda già nel filo, con la stessa forma. Uno appena tolto lascia al suo posto come rimetterlo. */
@Composable
internal fun ArgomentiNelFilo(domanda: CosaNelFilo.Domanda) {
    val allegati = domanda.allegati
    val ambiente = LocalAmbiente.current
    val stati by ambiente.bozza.stati.collectAsState()
    var visti by remember(domanda.testo) { mutableStateOf(allegati) }
    if (allegati.any { a -> visti.none { it.chi == a.chi } }) visti = allegati
    if (visti.isEmpty() && domanda.testo.isBlank()) BasicText("Hai tolto ciò che avevi chiesto qui", style = Tema.testoTenue)
    visti.forEach { visto ->
        key(visto.chi) {
            val allegato = allegati.find { it.chi == visto.chi }
            if (allegato == null) {
                Box(
                    Modifier.clip(RoundedCornerShape(Tema.raggio)).premibile { ambiente.argomenti.rimetti(visto) }.heightIn(min = Tema.polpastrello).padding(horizontal = 8.dp),
                    contentAlignment = Alignment.CenterEnd,
                ) { Rimetti(visto.nomeBreve) }
            } else {
                val menu = Menu(nomeIntero(allegato), voci = ambiente.argomenti.voci(allegato), cosa = CosaTrascinabile(allegato.nomeBreve, allegato))
                RigaArgomento(allegato, stato = stati[allegato.chi], menu = menu, aDestra = true) { ambiente.argomenti.apri(allegato) }
            }
        }
    }
}

/** Un argomento: una foto ha la sua anteprima, il resto il nome. [aDestra]: dal lato di chi ha fatto la domanda. */
@Composable
internal fun RigaArgomento(allegato: Allegato, modifier: Modifier = Modifier, stato: StatoArgomento? = null, menu: Menu? = null, aDestra: Boolean = false, alTocco: () -> Unit) {
    val rotto = stato?.siUsa == false
    val sotto = stato?.frase ?: allegato.intervallo?.inFrase()
    val lato = if (aDestra) 8.dp else LATO_IN_BARRA
    Row(
        modifier.then(if (aDestra) Modifier else Modifier.fillMaxWidth()).clip(RoundedCornerShape(Tema.raggio))
            .premibile(menu, alTocco)
            .semantics { contentDescription = listOfNotNull(allegato.nomeBreve.take(LETTO_AD_ALTA_VOCE), allegato.quanto, sotto).joinToString(", ") }
            .heightIn(min = Tema.polpastrello).padding(horizontal = lato, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp, if (aDestra) Alignment.End else Alignment.Start),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (allegato is Allegato.Immagine && !rotto) Anteprima(allegato)
        Column(if (aDestra) Modifier.weight(1f, fill = false) else Modifier.weight(1f), horizontalAlignment = if (aDestra) Alignment.End else Alignment.Start) {
            NomeAccorciato(allegato, Tema.testoTenue.copy(color = if (rotto) Tema.coloreTenue else Tema.coloreTesto))
            if (sotto != null) {
                BasicText(sotto, style = Tema.testoTenue.copy(color = if (rotto || stato?.tipo == StatoArgomento.Tipo.NON_CI_STA) Tema.accento else Tema.coloreTenue, textAlign = if (aDestra) TextAlign.End else TextAlign.Start))
            }
        }
    }
}

@Composable
private fun Anteprima(foto: Allegato.Immagine) {
    // L'indirizzo c'è da subito, la foto quando è copiata: a ogni copia finita si riprova. Una già letta è in memoria.
    val finite by LocalAmbiente.current.argomenti.copieFinite.collectAsState()
    val immagine = key(foto.indirizzo, finite) { Icone.immagine(Icona.Immagine(foto.indirizzo)) }
    Box(Modifier.size(ANTEPRIMA).clip(RoundedCornerShape(6.dp)).background(Tema.bordo)) {
        if (immagine != null) Image(immagine, contentDescription = null, Modifier.size(ANTEPRIMA), contentScale = ContentScale.Crop)
    }
}

@Composable
internal fun Rimetti(cosa: String) = BasicText("Rimetti ${cosa.take(LETTO_AD_ALTA_VOCE)}", style = Tema.testoComando.copy(fontSize = Tema.testoTenue.fontSize), maxLines = 1, overflow = TextOverflow.Ellipsis)

/**
 * Il nome troppo lungo di un file perde il mezzo e non la fine: «contratto di aff…2026.pdf · 40 pagine». Di un testo e di
 * una pagina si legge l'inizio. Coi caratteri grandi prima si va a capo.
 */
@Composable
private fun NomeAccorciato(allegato: Allegato, stile: TextStyle) {
    val righe = if (LocalDensity.current.fontScale >= CARATTERI_GRANDI) 2 else 1
    if (allegato !is Allegato.File) return BasicText(allegato.nomeBreve.take(LETTO_AD_ALTA_VOCE), style = stile, maxLines = righe, overflow = TextOverflow.Ellipsis)
    SenzaIlMezzo(allegato.nomeBreve, stile, righe, allegato.quanto)
}

/** Un nome di file: se non ci sta perde il mezzo, e l'estensione e la [coda] restano. */
@Composable
internal fun SenzaIlMezzo(nome: String, stile: TextStyle, righe: Int, coda: String? = null) {
    val misura = rememberTextMeasurer()
    BoxWithConstraints {
        val scritto = remember(nome, coda, stile, constraints.maxWidth, righe) { accorciato(nome, coda, misura, stile, constraints.maxWidth, righe) }
        BasicText(scritto, style = stile, maxLines = righe, overflow = TextOverflow.Ellipsis)
    }
}

private fun accorciato(nome: String, coda: String?, misura: TextMeasurer, stile: TextStyle, larghezza: Int, righe: Int): String {
    val fine = coda?.let { " · $it" }.orEmpty()
    fun ciSta(testo: String) = !misura.measure(testo, stile, maxLines = righe, constraints = Constraints(maxWidth = larghezza)).hasVisualOverflow
    if (ciSta(nome + fine)) return nome + fine
    fun tagliato(lettere: Int) = nome.take(lettere - lettere / 3).trimEnd() + "…" + nome.takeLast(lettere / 3).trimStart() + fine
    var buono = 3
    var troppo = nome.length
    while (troppo - buono > 1) ((buono + troppo) / 2).let { if (ciSta(tagliato(it))) buono = it else troppo = it }
    return tagliato(buono)
}

private fun nomeIntero(allegato: Allegato) = (allegato as? Allegato.Immagine)?.nome ?: allegato.nomeBreve.let { if (it.length > LETTO_AD_ALTA_VOCE) it.take(LETTO_AD_ALTA_VOCE) + "…" else it }

private const val MASSIMO_IN_BARRA = 3
private val LATO_IN_BARRA = 20.dp
private val ANTEPRIMA = 32.dp
private const val CARATTERI_GRANDI = 1.5f

/** Le lettere di un testo allegato che bastano a riconoscerlo. */
private const val LETTO_AD_ALTA_VOCE = 200

/** Tanti argomenti, aperti tutti, scorrono qui dentro: la barra non copre la schermata. Cresce coi caratteri, o tre righe con la loro frase si taglierebbero. */
private val ALTEZZA_IN_BARRA = 240.dp
