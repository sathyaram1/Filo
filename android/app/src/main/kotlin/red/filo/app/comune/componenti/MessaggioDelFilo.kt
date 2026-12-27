package red.filo.app.comune.componenti

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.nomeBreve

/**
 * Un messaggio del filo, di qualunque tipo: chi ha parlato si capisce dal lato, la domanda a destra e il resto a sinistra.
 * [stato]: una riga tenue sotto, come «parte appena c'è rete». Il tocco apre da sé un gruppo, o un allegato tagliato. Un
 * gruppo `soloQui` non si trascina e non ha «Chiedi a Filo», qualunque [menu] gli si dia.
 * [alSeguito]: chi fa partire le parole di un'azione, con `Servizi.segui`; senza, non si vedono.
 */
@Composable
fun MessaggioDelFilo(
    cosa: CosaNelFilo,
    modifier: Modifier = Modifier,
    stato: String? = null,
    menu: Menu? = null,
    alAnnulla: () -> Unit = {},
    alSeguito: ((Seguito) -> Unit)? = null,
    alTocco: () -> Unit = {},
) {
    val azione = cosa as? CosaNelFilo.Azione
    val seguiti = azione?.seguiti?.takeIf { alSeguito != null && !azione.annullata }.orEmpty()
    val accanto = seguiti.firstOrNull()?.takeIf { azione?.disfa == null && azione?.daScegliere != true }
    val vaSotto = accanto != null && accanto.testo.length * LocalDensity.current.fontScale > LETTERE_ACCANTO
    val nelMenu = if (azione?.daScegliere == true) emptyList() else seguiti.filter { it != accanto }.map { VoceDiMenu(it.testo) { alSeguito?.invoke(it) } }
    val menuIntero = if (nelMenu.isEmpty()) menu else (menu ?: Menu(azione!!.testo)).let { it.copy(voci = it.voci + nelMenu) }
    val tocco = azione?.tocco?.takeIf { alSeguito != null && !azione.annullata }
    var aperto by rememberSaveable { mutableStateOf(false) }
    var tagliato by remember { mutableStateOf(false) }
    val ambiente = LocalAmbiente.current
    val gruppo = cosa as? CosaNelFilo.Gruppo
    val domanda = cosa is CosaNelFilo.Domanda
    val lato = if (domanda) Alignment.End else Alignment.Start
    // «Annulla» è alto un polpastrello da sé: il respiro lo ha il testo accanto, così sparendo non accorcia la riga.
    val respiro = if (cosa is CosaNelFilo.Azione) 0.dp else RESPIRO
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio))
            .premibile(if (gruppo?.soloQui == true) menuIntero?.copy(cosa = null) else menuIntero) {
                when {
                    gruppo?.schermata != null -> ambiente.naviga(gruppo.schermata, gruppo.riferimento)
                    gruppo != null || tagliato -> aperto = !aperto
                    tocco != null -> alSeguito?.invoke(tocco)
                    else -> alTocco()
                }
            }
            .heightIn(min = Tema.polpastrello)
            .padding(start = if (domanda) 48.dp else Tema.margine, end = Tema.margine, top = respiro, bottom = respiro),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        horizontalAlignment = lato,
    ) {
        when (cosa) {
            is CosaNelFilo.Domanda -> {
                cosa.allegati.forEach {
                    BasicText(
                        it.nomeBreve,
                        style = Tema.testoTenue.copy(textAlign = TextAlign.End),
                        maxLines = if (aperto) Int.MAX_VALUE else 1,
                        overflow = TextOverflow.Ellipsis,
                        onTextLayout = { posato -> if (posato.hasVisualOverflow) tagliato = true },
                    )
                }
                if (cosa.testo.isNotBlank()) BasicText(cosa.testo, style = Tema.testo.copy(fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End))
            }
            is CosaNelFilo.Risposta -> {
                if (!cosa.finita) TestoDiFilo(cosa.testo, Modifier.semantics { stateDescription = "Filo sta rispondendo" }, cresce = true)
                else if (cosa.testo.isNotEmpty()) TestoDiFilo(cosa.testo)
                cosa.errore?.let { TestoDiFilo(it.frase, style = Tema.testoTenue) }
            }
            is CosaNelFilo.Azione -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                val barrata = if (cosa.annullata) Tema.testo.copy(color = Tema.coloreTenue, textDecoration = TextDecoration.LineThrough) else Tema.testo
                BasicText(cosa.testo, Modifier.weight(1f).padding(vertical = RESPIRO), style = barrata)
                if (cosa.annullata) BasicText("Annullata", style = Tema.testoTenue)
                if (cosa.disfa != null && !cosa.annullata) Parola(cosa.disfa.parola, alAnnulla)
                if (accanto != null && !vaSotto) Parola(accanto.testo) { alSeguito?.invoke(accanto) }
            }
            is CosaNelFilo.Gruppo -> {
                // Alto quanto basta al polpastrello: aprendosi, il titolo resta dov'era.
                BasicText(cosa.titolo, Modifier.heightIn(min = Tema.polpastrello - RESPIRO * 2), style = Tema.testo)
                if (aperto) {
                    cosa.righe.forEach { BasicText(it, style = Tema.testoTenue) }
                    val altre = cosa.quanti - cosa.righe.size
                    if (altre > 0) BasicText(if (altre == 1) "e un'altra" else "e altre $altre", style = Tema.testoTenue)
                }
            }
            is CosaNelFilo.Nota -> BasicText(cosa.testo, style = Tema.testoTenue)
        }
        if (accanto != null && vaSotto) Parola(accanto.testo, Modifier.align(Alignment.End)) { alSeguito?.invoke(accanto) }
        if (azione?.daScegliere == true) seguiti.forEach { Parola(it.testo, Modifier.offset(x = (-16).dp)) { alSeguito?.invoke(it) } }
        if (azione?.annullata == true && azione.disfa?.dopo != null) BasicText(azione.disfa.dopo, Modifier.padding(bottom = RESPIRO), style = Tema.testoTenue)
        if (stato != null) BasicText(stato, Modifier.padding(bottom = RESPIRO - respiro), style = Tema.testoTenue)
    }
}

/** Una parola che si tocca. Il respiro attorno esce nel margine: a destra finisce dove finisce «Annullata». */
@Composable
private fun Parola(testo: String, modifier: Modifier = Modifier, alTocco: () -> Unit) = Box(
    modifier.offset(x = 8.dp).clip(RoundedCornerShape(Tema.raggio)).premibile(alTocco = alTocco)
        .defaultMinSize(Tema.polpastrello, Tema.polpastrello).padding(horizontal = 8.dp),
    contentAlignment = Alignment.Center,
) { BasicText(testo, style = Tema.testoComando) }

@Composable
private fun Parola(testo: String, alTocco: () -> Unit) = Parola(testo, Modifier, alTocco)

/** Quante lettere stanno accanto alla frase senza ridurla a una colonna stretta: oltre, o coi caratteri ingranditi, la parola va sotto. */
private const val LETTERE_ACCANTO = 12

private val RESPIRO = 12.dp
