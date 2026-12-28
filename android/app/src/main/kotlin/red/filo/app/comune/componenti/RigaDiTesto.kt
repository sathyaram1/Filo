package red.filo.app.comune.componenti

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import red.filo.app.comune.contratti.Menu

/**
 * La riga di testo: un risultato, una voce dell'elenco, la proposta sopra le quattro app, una voce della pagina di Filo.
 * Un testo tagliato si legge intero con la pressione lunga, anche senza un [menu].
 */
@Composable
fun RigaDiTesto(
    testo: String,
    modifier: Modifier = Modifier,
    sotto: String? = null,
    icona: Painter? = null,
    /** A destra: il valore di un'impostazione. */
    valore: String? = null,
    /** Evidenziata: è quella che fa Invio. */
    accesa: Boolean = false,
    /** Fa qualcosa, fra righe che informano e basta. */
    comando: Boolean = false,
    /** Un lavoro in corso, fra 0 e 1: la riempie da sinistra. */
    quanto: Float? = null,
    /** Va a capo invece di tagliare, dove ciò che c'è scritto va letto prima di decidere. */
    intera: Boolean = false,
    menu: Menu? = null,
    /** Su quante righe va a capo prima di tagliarsi: di più dove il testo dice cosa fare. */
    righe: Int = 2,
<<<<<<< origin/main
    /** Il pezzo di [testo] che si deve vedere per primo. */
    evidenza: String? = null,
=======
    /** Il nome di un file: se è lungo si taglia nel mezzo, e l'estensione si legge. Quello intero lo porta il [menu]. */
    nomeDiFile: Boolean = false,
>>>>>>> ORIG_HEAD
    /** Se si può mandare via spingendola di lato. */
    alVia: (() -> Unit)? = null,
    /** Nullo se non fa niente: allora non sembra toccabile. */
    alTocco: (() -> Unit)?,
) {
    var nomeTagliato by remember(testo) { mutableStateOf(false) }
    var sottoTagliato by remember(sotto) { mutableStateOf(false) }
    val spinta = if (alVia == null) Modifier else Modifier.siMandaVia(testo, alVia = alVia)
    val accento = Tema.accento
    val velo = when { accesa -> Tema.VELO_ACCESO; comando || quanto != null -> VELO_COMANDO; else -> 0f }
    Row(
        modifier.then(spinta).fillMaxWidth().clip(RoundedCornerShape(Tema.raggio))
            .background(if (velo > 0) accento.copy(alpha = velo) else Color.Transparent)
            .then(if (quanto == null) Modifier else Modifier.riempita(quanto, accento.copy(alpha = Tema.VELO_ACCESO)))
            .then(
                if (alTocco == null) Modifier.semantics(mergeDescendants = true) {}
                else Modifier.premibile(if (nomeTagliato || sottoTagliato) menu.colTestoIntero(testo, sotto) else menu, alTocco),
            )
            .semantics { if (accesa) selected = true }
            .heightIn(min = Tema.riga)
            .padding(horizontal = Tema.margine, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icona != null) Image(icona, contentDescription = null, Modifier.size(32.dp))
        Column(Modifier.weight(1f)) {
<<<<<<< origin/main
            BasicText(testo.con(evidenza), style = (if (comando) Tema.testoComando else Tema.testo).sulloSfondo(), maxLines = if (intera) Int.MAX_VALUE else righe, overflow = TextOverflow.Ellipsis, onTextLayout = { nomeTagliato = it.hasVisualOverflow })
=======
            if (nomeDiFile) SenzaIlMezzo(testo, Tema.testo.sulloSfondo(), righe)
            else BasicText(testo, style = (if (comando) Tema.testoComando else Tema.testo).sulloSfondo(), maxLines = if (intera) Int.MAX_VALUE else righe, overflow = TextOverflow.Ellipsis, onTextLayout = { nomeTagliato = it.hasVisualOverflow })
>>>>>>> ORIG_HEAD
            if (sotto != null) BasicText(sotto, style = Tema.testoTenue.sulloSfondo(), maxLines = if (intera) Int.MAX_VALUE else 1, overflow = TextOverflow.Ellipsis, onTextLayout = { sottoTagliato = it.hasVisualOverflow })
        }
        if (valore != null) BasicText(valore, Modifier.alPiuMeta(), style = Tema.testoTenue.copy(textAlign = TextAlign.End))
    }
}

/** Più lieve di [Tema.VELO_ACCESO]: sotto un avanzamento si deve vedere quanto manca. */
private const val VELO_COMANDO = 0.08f

private fun Modifier.riempita(quanto: Float, colore: Color) = drawBehind { drawRect(colore, size = Size(size.width * quanto, size.height)) }
    .semantics { progressBarRangeInfo = ProgressBarRangeInfo(quanto, 0f..1f) }

/** In grassetto l'ultima volta che c'è: ciò che si evidenzia sta dopo il verbo, e il verbo può contenerlo. */
private fun String.con(evidenza: String?) = buildAnnotatedString {
    append(this@con)
    val dove = if (evidenza.isNullOrEmpty()) -1 else lastIndexOf(evidenza)
    if (dove >= 0) addStyle(SpanStyle(fontWeight = FontWeight.Bold), dove, dove + evidenza!!.length)
}

/** Un valore lungo va a capo nella sua metà: preso tutto lo spazio, la riga direbbe quanto ma non di che cosa. */
private fun Modifier.alPiuMeta() = layout { cosa, spazio ->
    val posto = cosa.measure(spazio.copy(minWidth = 0, maxWidth = if (spazio.hasBoundedWidth) spazio.maxWidth / 2 else spazio.maxWidth))
    layout(posto.width, posto.height) { posto.place(0, 0) }
}

/** Il menu di una cosa col testo tagliato: porta il testo intero, e c'è anche dove l'area non ne ha messo uno. */
internal fun Menu?.colTestoIntero(nome: String, sotto: String? = null): Menu = when {
    this == null -> Menu(nome, sotto)
    spiegazione == null -> copy(spiegazione = if (titolo == nome) sotto else listOfNotNull(nome, sotto).joinToString("\n"))
    else -> this
}
