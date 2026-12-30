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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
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
import androidx.compose.ui.unit.dp
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.VoceDiMenu

/**
 * Un messaggio del filo, di qualunque tipo: chi ha parlato si capisce dal lato, la domanda a destra e il resto a sinistra.
 * [stato]: una riga tenue sotto, come «parte appena c'è rete». [sotto]: lo stesso posto riempito da chi manda le domande,
 * che può volere un sì o un no: si prende da `servizi.aree.domande.stati`. Il tocco apre da sé un gruppo, e un argomento.
 * Un gruppo `soloQui` non si trascina e non ha «Chiedi a Filo», qualunque [menu] gli si dia.
 * [alSeguito]: chi fa partire le parole di un'azione, con `Servizi.segui`; senza, non si vedono.
 */
@Composable
fun MessaggioDelFilo(
    cosa: CosaNelFilo,
    modifier: Modifier = Modifier,
    stato: String? = null,
    menu: Menu? = null,
    /** Per la pressione lunga su un pezzo solo della risposta. */
    menuDi: MenuDiUnPezzo? = null,
    /** Un gruppo che nasce aperto: ci si è arrivati cercando una cosa che sta dentro. */
    giaAperto: Boolean = false,
    /**
     * Se il comando che disfa non si chiama con la parola dell'azione: «Riprova», dopo un tentativo andato male. Su una riga già
     * annullata prende il posto di «Annullata»: «Rimetti».
     */
    annulla: String? = null,
    /** Falso se adesso non si disfa, o non lo si offre ancora: il resto della riga resta com'è. */
    siAnnulla: Boolean = true,
    sotto: SottoIlMessaggio? = null,
    alAnnulla: () -> Unit = {},
    alSeguito: ((Seguito) -> Unit)? = null,
    /** Senza, toccare il messaggio non fa niente. */
    alTocco: (() -> Unit)? = null,
) {
    val azione = cosa as? CosaNelFilo.Azione
    val seguiti = azione?.seguiti?.takeIf { alSeguito != null && !azione.annullata }.orEmpty()
    val accanto = seguiti.firstOrNull()?.takeIf { azione?.disfa == null && azione?.daScegliere != true }
    val vaSotto = accanto != null && accanto.testo.length * LocalDensity.current.fontScale > LETTERE_ACCANTO
    val nelMenu = if (azione?.daScegliere == true) emptyList() else seguiti.filter { it != accanto }.map { VoceDiMenu(it.testo) { alSeguito?.invoke(it) } }
    val menuIntero = if (nelMenu.isEmpty()) menu else (menu ?: Menu(azione!!.testo)).let { it.copy(voci = it.voci + nelMenu) }
    val tocco = azione?.tocco?.takeIf { alSeguito != null && !azione.annullata }
    val cercata = LocalCercata.current
    val servono = ((cercata?.posto ?: 0) + RIGHE_PER_VOLTA - 1) / RIGHE_PER_VOLTA * RIGHE_PER_VOLTA
    var aperto by rememberSaveable { mutableStateOf(giaAperto) }
    var mostrate by rememberSaveable { mutableStateOf(maxOf(RIGHE_PER_VOLTA, servono)) }
    // Cercata di nuovo mentre il gruppo è già qui, magari richiuso.
    LaunchedEffect(cercata) { if (cercata != null) { aperto = aperto || giaAperto; mostrate = maxOf(mostrate, servono) } }
    val ambiente = LocalAmbiente.current
    val gruppo = cosa as? CosaNelFilo.Gruppo
    val domanda = cosa is CosaNelFilo.Domanda
    val lato = if (domanda) Alignment.End else Alignment.Start
    // «Annulla» è alto un polpastrello da sé: il respiro lo ha il testo accanto, così sparendo non accorcia la riga.
    val respiro = if (cosa is CosaNelFilo.Azione) 0.dp else RESPIRO
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio))
            .premibile(
                menuIntero.con(sotto, cosa).let { if (gruppo?.soloQui == true) it?.copy(cosa = null) else it },
                when {
                    gruppo?.schermata != null -> ({ ambiente.naviga(gruppo.schermata, gruppo.riferimento) })
                    gruppo != null -> ({ aperto = !aperto })
                    tocco != null && alSeguito != null -> ({ alSeguito(tocco) })
                    else -> sotto?.alTocco ?: alTocco
                },
            )
            .heightIn(min = Tema.polpastrello)
            .padding(start = if (domanda) 48.dp else Tema.margine, end = Tema.margine, top = respiro, bottom = respiro),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        horizontalAlignment = lato,
    ) {
        when (cosa) {
            is CosaNelFilo.Domanda -> {
                ArgomentiNelFilo(cosa)
                if (cosa.testo.isNotBlank()) Scritta(cosa.testo, style = Tema.testo.copy(fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End))
            }
            is CosaNelFilo.Risposta -> {
                val siApre = { indirizzo: String -> !cosa.haLetto || indirizzo in cosa.fonti }
                if (!cosa.finita) TestoDiFilo(cosa.testo, Modifier.semantics { stateDescription = "Filo sta rispondendo" }, cresce = true, menuDi = menuDi, siApre = siApre)
                else if (cosa.testo.isNotEmpty()) TestoDiFilo(cosa.testo, menuDi = menuDi, siApre = siApre)
                cosa.errore?.let { TestoDiFilo(it.frase, style = Tema.testoTenue) }
            }
            is CosaNelFilo.Azione -> {
                val barrata = if (cosa.annullata) Tema.testo.copy(color = Tema.coloreTenue, textDecoration = TextDecoration.LineThrough) else Tema.testo
                val comando = cosa.disfa?.takeIf { siAnnulla && (!cosa.annullata || annulla != null) }?.let { annulla ?: it.parola }
                // Coi caratteri grandi una parola accanto lascerebbe al testo una colonna di due lettere: va sotto, larga.
                val ciSta = LocalDensity.current.fontScale < CARATTERI_GRANDI
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Scritta(cosa.testo, Modifier.weight(1f).padding(vertical = RESPIRO), style = barrata)
                    if (cosa.annullata && comando == null && ciSta) BasicText("Annullata", style = Tema.testoTenue)
                    if (comando != null && ciSta) Parola(comando, alTocco = alAnnulla)
                    if (accanto != null && !vaSotto) Parola(accanto.testo) { alSeguito?.invoke(accanto) }
                }
                if (cosa.annullata && comando == null && !ciSta) BasicText("Annullata", style = Tema.testoTenue)
                if (comando != null && !ciSta) Parola(comando, Modifier.offset(x = (-16).dp).fillMaxWidth(), Alignment.CenterStart, alAnnulla)
            }
            is CosaNelFilo.Gruppo -> {
                // Alto quanto basta al polpastrello: aprendosi, il titolo resta dov'era.
                Scritta(cosa.titolo, Modifier.heightIn(min = Tema.polpastrello - RESPIRO * 2), style = Tema.testo)
                if (aperto) {
                    cosa.righe.take(mostrate).forEach { Scritta(it, style = Tema.testoTenue) }
                    val altre = maxOf(cosa.quanti, cosa.righe.size) - minOf(mostrate, cosa.righe.size)
                    if (altre > 0) {
                        val ceNeSono = cosa.righe.size > mostrate
                        Box(
                            if (ceNeSono) Modifier.fillMaxWidth().premibile { mostrate += RIGHE_PER_VOLTA }.heightIn(min = Tema.polpastrello) else Modifier,
                            contentAlignment = Alignment.CenterStart,
                        ) { BasicText(if (altre == 1) "e un'altra" else "e altre $altre", style = if (ceNeSono) Tema.testoComando else Tema.testoTenue) }
                    }
                }
            }
            is CosaNelFilo.Nota -> Scritta(cosa.testo, style = Tema.testoTenue)
        }
        if (accanto != null && vaSotto) Parola(accanto.testo, Modifier.align(Alignment.End)) { alSeguito?.invoke(accanto) }
        if (azione?.daScegliere == true) seguiti.forEach { Parola(it.testo, Modifier.offset(x = (-16).dp)) { alSeguito?.invoke(it) } }
        if (azione?.annullata == true && azione.disfa?.dopo != null) BasicText(azione.disfa.dopo, Modifier.padding(bottom = RESPIRO), style = Tema.testoTenue)
        (sotto?.testo ?: stato)?.let {
            val domandaDiFilo = sotto?.chiede == true && sotto.risposte.isNotEmpty()
            BasicText(it, Modifier.padding(bottom = RESPIRO - respiro), style = if (domandaDiFilo) Tema.testo.copy(fontWeight = FontWeight.SemiBold) else Tema.testoTenue.copy(textAlign = if (domanda) TextAlign.End else TextAlign.Start))
        }
        if (!sotto?.risposte.isNullOrEmpty()) {
            // Due affiancate hanno mezza riga l'una: una più lunga, o coi caratteri grandi, si spezzerebbe.
            if (sotto.risposte.any { it.testo.length * LocalDensity.current.fontScale > LETTERE_A_META }) {
                sotto.risposte.forEach { UnaRisposta(it, Modifier.fillMaxWidth()) }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(24.dp)) { sotto.risposte.forEach { UnaRisposta(it, Modifier.weight(1f)) } }
            }
        }
    }
}

@Composable
private fun UnaRisposta(risposta: VoceDiMenu, modifier: Modifier) = Box(
    modifier.clip(RoundedCornerShape(Tema.raggio)).premibile(alTocco = risposta.alTocco).heightIn(min = Tema.riga),
    contentAlignment = Alignment.CenterStart,
) { BasicText(risposta.testo, style = Tema.testoComando) }

private const val LETTERE_A_META = 18

/** Una parola che si tocca. Il respiro attorno esce nel margine: a destra finisce dove finisce «Annullata». */
@Composable
private fun Parola(testo: String, modifier: Modifier = Modifier, dove: Alignment = Alignment.Center, alTocco: () -> Unit) = Box(
    modifier.offset(x = 8.dp).clip(RoundedCornerShape(Tema.raggio)).premibile(alTocco = alTocco)
        .defaultMinSize(Tema.polpastrello, Tema.polpastrello).padding(8.dp),
    contentAlignment = dove,
) { BasicText(testo, style = Tema.testoComando) }

/** Quante lettere stanno accanto alla frase senza ridurla a una colonna stretta: oltre, o coi caratteri ingranditi, la parola va sotto. */
private const val LETTERE_ACCANTO = 12

/** Le voci di [sotto] stanno prima di quelle del messaggio, e il perché in testa. */
private fun Menu?.con(sotto: SottoIlMessaggio?, cosa: CosaNelFilo): Menu? {
    if (sotto == null || (sotto.voci.isEmpty() && sotto.spiegazione == null)) return this
    val menu = this ?: Menu((cosa as? CosaNelFilo.Domanda)?.testo?.takeIf { it.isNotBlank() } ?: "Filo")
    return menu.copy(spiegazione = sotto.spiegazione ?: menu.spiegazione, voci = sotto.voci + menu.voci)
}

private val RESPIRO = 12.dp
private const val CARATTERI_GRANDI = 1.5f

/** Le notifiche di una giornata piena disegnate tutte insieme fermerebbero lo schermo. */
private const val RIGHE_PER_VOLTA = 60
