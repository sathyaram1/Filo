package red.filo.app.comune.componenti

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import java.util.concurrent.atomic.AtomicBoolean
import red.filo.app.comune.contratti.Menu

/**
 * Il testo che l'utente aveva davanti quando ha toccato «Manda», e il suo sì a mandarlo. Senza uno di questi nessun messaggio
 * parte, e nasce solo nel tasto di [Campo]: né un modello, né un'azione, né un lavoro in sottofondo ne possono fare uno.
 * Regola: patterns/android-aree-e-contratti.md, sentinella in tests/unit/android.test.mjs.
 */
class TestoToccato private constructor(val testo: String) {
    private val speso = AtomicBoolean()

    /** → vero la prima volta: un tocco manda una volta sola. */
    fun spendi(): Boolean = speso.compareAndSet(false, true)

    companion object {
        /**
         * Un testo da mandare e, attaccato, il tasto che lo manda. È uno di chi scrive e non di Filo: rientrato, col peso delle
         * sue parole. Toccandolo ci si scrive dentro.
         */
        @Composable
        fun Campo(
            testo: String,
            /** Cambia quando il testo l'ha riscritto Filo: allora prende il posto di quello in vista. */
            versione: Any,
            invito: String,
            /** Cosa dice il tasto. Nullo: da qui non si manda, e al suo posto c'è [altrimenti]. */
            manda: String?,
            /** Il tasto che porta il testo altrove senza mandarlo. */
            altrimenti: String?,
            /** Perché non si può ancora mandare, dato il testo com'è adesso. */
            manca: (String) -> String? = { null },
            /** Nasce già aperto, con la tastiera. */
            siScrive: Boolean = false,
            menu: Menu? = null,
            alVia: (() -> Unit)? = null,
            alCambio: (String) -> Unit,
            alAltrimenti: (String) -> Unit,
            alManda: (TestoToccato) -> Unit,
        ) {
            var valore by remember(versione) { mutableStateOf(TextFieldValue(testo, TextRange(testo.length))) }
            var scrive by remember(versione) { mutableStateOf(siScrive) }
            val stile = Tema.testo.copy(fontWeight = FontWeight.SemiBold)
            Column(Modifier.fillMaxWidth().padding(start = RIENTRO)) {
                if (scrive) {
                    val fuoco = remember { FocusRequester() }
                    var preso by remember { mutableStateOf(false) }
                    // La forma nuova del campo avvisa di ogni lettera un attimo dopo: chi tocca «Manda» di fretta perderebbe l'ultima.
                    @Suppress("DEPRECATION")
                    BasicTextField(
                        valore,
                        { nuovo -> val cambiato = nuovo.text != valore.text; valore = nuovo; if (cambiato) alCambio(nuovo.text) },
                        Modifier.fillMaxWidth().focusRequester(fuoco)
                            .onFocusChanged { if (it.isFocused) preso = true else if (preso) scrive = false }
                            .semantics { contentDescription = invito }
                            .heightIn(min = Tema.polpastrello).padding(horizontal = Tema.margine, vertical = 12.dp),
                        textStyle = stile,
                        cursorBrush = SolidColor(Tema.accento),
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        decorationBox = { campo -> Box(contentAlignment = Alignment.CenterStart) { if (valore.text.isEmpty()) BasicText(invito, style = Tema.testo.copy(color = Tema.coloreTenue)); campo() } },
                    )
                    LaunchedEffect(Unit) { fuoco.requestFocus() }
                } else {
                    val spinta = if (alVia == null) Modifier else Modifier.siMandaVia(versione, "Rifiuta la risposta", alVia)
                    Box(
                        spinta.fillMaxWidth().clip(RoundedCornerShape(Tema.raggio)).premibile(menu) { scrive = true }
                            .heightIn(min = Tema.polpastrello).padding(horizontal = Tema.margine, vertical = 12.dp),
                        contentAlignment = Alignment.CenterStart,
                    ) { BasicText(valore.text.ifEmpty { invito }, style = if (valore.text.isEmpty()) Tema.testo.copy(color = Tema.coloreTenue) else stile) }
                }
                val perche = manca(valore.text)
                when {
                    valore.text.isBlank() -> Unit
                    perche != null -> BasicText(perche, Modifier.padding(horizontal = Tema.margine, vertical = 4.dp), style = Tema.testoTenue)
                    // Il fondo colorato non arriva al bordo dello schermo: tiene il margine del testo.
                    manda != null -> RigaDiTesto(manda, Modifier.padding(end = Tema.margine), comando = true, intera = true) { alManda(TestoToccato(valore.text)) }
                    altrimenti != null -> RigaDiTesto(altrimenti, Modifier.padding(end = Tema.margine), comando = true, intera = true) { alAltrimenti(valore.text) }
                }
            }
        }

        private val RIENTRO = 32.dp
    }
}
