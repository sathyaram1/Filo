package red.filo.app.aree.mani

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.componenti.siMandaVia

/** Ciò che la striscia può chiedere. Un tocco sulla conferma arriva qui solo se è di un dito vero. */
internal interface Comandi {
    /** Il tasto «Ferma»: un compito chiesto a parole si può ancora riprendere. */
    fun alt()

    /** Chiude il compito. */
    fun ferma()
    fun riprendi()
    fun mandaVia()
    fun passi()
    fun maiPiu()
    fun cambia(pacchetto: String)
    fun rispondi(domanda: Stato, risposta: Any)
}

/**
 * Lavoro, domande, pausa e fine: un posto solo, che cambia frase. [conVoce]: c'è una lettura dello schermo, e solo allora i
 * tasti si premono anche senza un dito. [coperta]: un'altra app le sta sopra.
 */
@Composable
internal fun Striscia(stato: Stato, comandi: Comandi, conVoce: Boolean = false, coperta: Boolean = false, icona: Painter? = null, pronta: Boolean = false) {
    // L'utente sta rispondendo in Filo, e niente guarda lo schermo.
    if (stato == Stato.Aspetta) return
    // Un tocco partito verso l'app, o verso il tasto di prima, non risponde a ciò che è comparso adesso.
    var pronto by remember(stato) { mutableStateOf(pronta) }
    LaunchedEffect(stato) { delay(Motore.SVELTO); pronto = true }
    var menu by remember(stato) { mutableStateOf(false) }
    val alVia: (() -> Unit)? = when (stato) {
        is Stato.Pausa, is Stato.Finito -> comandi::mandaVia
        is Stato.Domanda, is Stato.AppNuova, is Stato.AltraApp, is Stato.Ancora -> ({ comandi.rispondi(stato, false) })
        else -> null
    }
    val forma = RoundedCornerShape(Tema.raggio)
    val apre = stato is Stato.Lavora || stato is Stato.Pausa || stato is Stato.Finito
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp)
            .then(if (alVia == null) Modifier else Modifier.siMandaVia(stato, if (stato is Stato.Domanda) "No" else "Manda via", alVia))
            .clip(forma).background(Tema.sfondo).border(1.dp, Tema.bordo, forma)
            // Mentre lavora ogni tocco ferma, lungo o corto: le altre scelte si trovano da fermo.
            .combinedClickable(onLongClick = { if (stato is Stato.Lavora && stato.passo != null) comandi.alt() else menu = !menu }, onLongClickLabel = "Altre scelte", onClick = { if (apre) comandi.passi() })
            .semantics { paneTitle = "Filo" }
            .padding(start = Tema.margine, end = 4.dp, top = 4.dp, bottom = 4.dp),
    ) {
        when (stato) {
            Stato.Fermo, Stato.Aspetta -> Unit
            is Stato.Lavora -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Frase(if (stato.passo == null) "Filo sta usando ${stato.app ?: "il telefono"}" else "${stato.app ?: "Filo"}: ${stato.passo}", Modifier.weight(1f))
                Tasto("Ferma", conVoce, pieno = true, alTocco = comandi::alt)
            }
            is Stato.Finito -> Frase(stato.frase, Modifier.fillMaxWidth().padding(end = 12.dp))
            is Stato.Pausa -> {
                Frase(stato.perche, Modifier.padding(end = 12.dp))
                Tasti(
                    { if (stato.cambia != null) Tasto("Cambia", conVoce) { comandi.cambia(stato.cambia) } },
                    { Tasto("Continua", conVoce, attivo = pronto, alTocco = comandi::riprendi) },
                )
            }
            is Stato.Ancora -> {
                Frase("Ho già fatto ${stato.passi} passi. Continuo?", Modifier.padding(end = 12.dp))
                Tasti({ Tasto("No", conVoce) { comandi.rispondi(stato, false) } }, { Tasto("Continua", conVoce, attivo = pronto) { comandi.rispondi(stato, true) } })
            }
            is Stato.AltraApp -> {
                Frase("Per farlo dovrei usare anche ${stato.app}. Posso?", Modifier.padding(end = 12.dp))
                Tasti({ Tasto("No", conVoce) { comandi.rispondi(stato, false) } }, { Tasto("Va bene", conVoce, attivo = pronto) { comandi.rispondi(stato, true) } })
            }
            is Stato.AppNuova -> {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (icona != null) Image(icona, null, Modifier.size(32.dp))
                    Frase("Posso usare ${stato.app}?", Modifier.weight(1f))
                }
                Scelta.entries.map { s -> @Composable { Tasto(s.parola, conVoce, attivo = pronto) { comandi.rispondi(stato, s) } } }.let { Tasti(*it.toTypedArray()) }
            }
            is Stato.Domanda -> Conferma(stato, pronto, coperta, conVoce, comandi)
        }
        if (menu) AltreScelte(stato, comandi, conVoce)
    }
}

/** Cambiano solo quando cambia ciò che dicono: la lettura dello schermo non parla a ogni gesto. */
@Composable
private fun Frase(testo: String, modifier: Modifier = Modifier) =
    BasicText(testo, modifier.heightIn(min = 24.dp).padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }, style = Tema.testo)

@Composable
private fun Conferma(stato: Stato.Domanda, pronto: Boolean, coperta: Boolean, conVoce: Boolean, comandi: Comandi) {
    val r = stato.richiesta
    val scorre = rememberScrollState()
    // Il testo che parte si legge tutto prima di poter dire sì.
    var letto by remember(stato) { mutableStateOf(false) }
    // Prima della misura il testo non è né corto né lungo: il tasto aspetta, ma l'avviso non compare per sparire subito.
    val misurato = scorre.maxValue != Int.MAX_VALUE
    val inFondo = misurato && scorre.value >= scorre.maxValue
    LaunchedEffect(stato, inFondo) { if (inFondo) letto = true }
    BasicText(listOfNotNull(stato.app, r.aChi).joinToString(" · "), Modifier.padding(top = 8.dp, end = 12.dp).semantics { liveRegion = LiveRegionMode.Assertive }, style = Tema.testo.copy(fontWeight = FontWeight.SemiBold))
    Column(Modifier.heightIn(max = ALTA).verticalScroll(scorre).padding(end = 12.dp, top = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (r.testo != null) BasicText("«${r.testo}»", style = Tema.testo)
        BasicText(r.frase, style = Tema.testoTenue)
        if (r.sparisce != null) BasicText("Sparisce ciò che c'era: «${r.sparisce}»", style = Tema.testoTenue)
        if (r.nota != null) BasicText(r.nota, style = Tema.testoTenue)
    }
    if (misurato && !letto && !inFondo) BasicText("Scorri: il testo continua", Modifier.padding(top = 4.dp), style = Tema.testoTenue)
    if (coperta) BasicText("Un'altra app copre questa domanda: chiudila per rispondere", Modifier.padding(top = 4.dp), style = Tema.testoTenue)
    Tasti(
        { Tasto("No", conVoce) { comandi.rispondi(stato, false) } },
        { Tasto(r.tasto, conVoce, attivo = !coperta && letto && pronto) { comandi.rispondi(stato, true) } },
    )
}

@Composable
private fun AltreScelte(stato: Stato, comandi: Comandi, conVoce: Boolean) {
    val spiegazione = when (stato) {
        is Stato.Domanda -> stato.richiesta.perche
        is Stato.AppNuova -> "Usala: leggo e tocco, e chiedo prima di cambiare qualcosa. Solo guardarla: leggo e scorro. Mai: non la apro."
        is Stato.AltraApp -> "La tua richiesta non la nomina. Il sì vale solo per questo compito."
        is Stato.Pausa -> "Finché non tocchi «Continua» non leggo e non tocco niente."
        is Stato.Ancora -> "Lo chiedo ogni ${Motore.PASSI} passi, perché un compito non giri a vuoto."
        else -> null
    }
    if (spiegazione != null) BasicText(spiegazione, Modifier.padding(top = 4.dp, end = 12.dp), style = Tema.testoTenue)
    if (stato is Stato.Lavora && stato.app != null || stato is Stato.Domanda || stato is Stato.Pausa && stato.app != null && stato.cambia == null) Tasto("Mai più quest'app", conVoce, alTocco = comandi::maiPiu)
    if (stato !is Stato.Finito && stato !is Stato.Lavora) Tasto("Chiudi il compito", conVoce, alTocco = comandi::ferma)
}

/** Il primo a sinistra e l'ultimo a destra, lontani. Coi caratteri ingranditi uno sotto l'altro. */
@Composable
private fun Tasti(vararg tasti: @Composable () -> Unit) {
    if (LocalDensity.current.fontScale > 1.3f) {
        Column(Modifier.padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { tasti.forEach { it() } }
    } else {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { tasti.forEach { Box(Modifier.weight(1f, fill = false)) { it() } } }
    }
}

/** Senza un'azione che un altro programma possa premere, salvo che ci sia una lettura dello schermo: lì preme lei per il dito. */
@Composable
private fun Tasto(testo: String, conVoce: Boolean, attivo: Boolean = true, pieno: Boolean = false, alTocco: () -> Unit) {
    val tocco by rememberUpdatedState(alTocco)
    var premuto by remember { mutableStateOf(false) }
    val forma = RoundedCornerShape(Tema.raggio)
    val velo = if (premuto) Tema.coloreTesto.copy(alpha = Tema.VELO_PREMUTO) else Color.Transparent
    Box(
        Modifier.then(if (pieno) Modifier else Modifier.padding(vertical = 4.dp))
            .clip(forma).background(if (pieno) Tema.accento else Color.Transparent).background(velo)
            .semantics(mergeDescendants = true) {
                role = Role.Button
                if (!attivo) disabled() else if (conVoce) onClick { tocco(); true }
            }
            .pointerInput(attivo) { detectTapGestures(onPress = { premuto = attivo; tryAwaitRelease(); premuto = false }) { if (attivo) tocco() } }
            .defaultMinSize(Tema.polpastrello, Tema.polpastrello).padding(horizontal = 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        val colore = when { pieno -> Tema.sfondo; attivo -> Tema.accento; else -> Tema.coloreTenue.copy(alpha = SPENTO) }
        BasicText(testo, style = Tema.testoComando.copy(color = colore))
    }
}

/** Oltre, il testo scorre: l'app sotto deve restare in vista. */
private val ALTA = 240.dp
private const val SPENTO = 0.6f
