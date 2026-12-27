package red.filo.app.aree.casa

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Velocity
import kotlin.math.abs
import kotlin.math.sign
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * I due piani che scorrono sulla casa, sotto lo stesso dito: 0 è la casa, 1 tutte le app salite dal basso, -1 il filo sceso
 * dall'alto. Segue il dito finché è giù; lasciata, va dalla parte verso cui si muoveva.
 */
@Stable
class Slitta(private val ambito: CoroutineScope, partenza: Int, private val alCambio: (Int) -> Unit) {
    private val dove = Animatable(partenza.toFloat())
    val posizione get() = dove.value

    /** Dov'è diretta, o dove sta: la dice la navigazione. */
    var lato by mutableStateOf(partenza)
        private set
    var altezza by mutableFloatStateOf(1f)
    var colFilo = false

    // Letti a ogni passo del dito: chi disegna deve sapere solo quando cambiano.
    val filoInVista by derivedStateOf { posizione < 0f }
    val chiusa by derivedStateOf { posizione == 0f }
    val coperta by derivedStateOf { abs(posizione) > 0.5f }

    private var verso = 0f
    private var corsa = 0f
    private var spinta = 0f

    /** Il piano che questo gesto muove: tornato in casa non passa all'altro. */
    private var piano = 0

    private var toccata = false
    private var distacco: Job? = null

    fun dito(giu: Boolean) {
        distacco?.cancel()
        if (giu) toccata = true
        // Gli ultimi passi del dito arrivano a chi scorre un istante dopo che si è alzato.
        else distacco = ambito.launch { withFrameNanos {}; toccata = false }
    }

    suspend fun vaiA(nuovo: Int) {
        lato = nuovo
        val velocita = spinta
        spinta = 0f
        dove.animateTo(nuovo.toFloat(), spring(stiffness = Spring.StiffnessMediumLow, visibilityThreshold = 0.0005f), velocita)
    }

    /** [passo] in pixel, positivo verso il basso. → quanti ne ha usati. */
    fun muovi(passo: Float): Float {
        if (piano == 0) piano = when {
            lato > 0 || posizione > 0 || posizione == 0f && passo < 0 -> 1
            lato < 0 || posizione < 0 || colFilo -> -1
            else -> return 0f
        }
        val nuova = (posizione - passo / altezza).coerceIn(minOf(piano, 0).toFloat(), maxOf(piano, 0).toFloat())
        val usati = (posizione - nuova) * altezza
        // Alzandosi il dito scivola di qualche pixel: non è un ripensamento.
        corsa = if (corsa * -usati >= 0) corsa - usati else -usati
        if (abs(corsa) > altezza * RIPENSAMENTO) verso = sign(corsa)
        // Subito, e non al prossimo disegno: due passi dello stesso istante partirebbero dallo stesso punto.
        ambito.launch(start = CoroutineStart.UNDISPATCHED) { dove.snapTo(nuova) }
        return usati
    }

    /** Il dito si è alzato a [velocita] pixel al secondo, positiva verso il basso. */
    fun lascia(velocita: Float) {
        val direzione = if (abs(velocita) > altezza * COLPETTO) -sign(velocita) else verso
        val meta = when {
            // Una mano che trema muove di poco: non basta a cambiare schermata, un colpetto veloce sì.
            piano == 0 || abs(posizione - lato) < APPENA && abs(velocita) <= altezza * COLPETTO || direzione == 0f -> lato
            direzione == sign(piano.toFloat()) -> piano
            else -> 0
        }
        verso = 0f
        corsa = 0f
        piano = 0
        spinta = -velocita / altezza
        if (meta == lato) ambito.launch { vaiA(lato) } else alCambio(meta)
    }

    /** L'«indietro» di Android fatto col dito dal bordo: [quanto] va da 0 a 1. */
    suspend fun indietro(quanto: Float) = dove.snapTo(lato * (1f - 0.9f * quanto))

    /** Per ciò che scorre dentro un piano: finché il piano non è aperto si muove lui, e in cima all'elenco il dito lo riporta giù. */
    val scorrimento = object : NestedScrollConnection {
        private val aMeta get() = posizione != 0f && abs(posizione) < 1f

        // Anche il filo che si porta da sé sulla parola cercata si dichiara un dito, e fermerebbe il piano a mezza strada.
        private fun colDito(source: NestedScrollSource) = source == NestedScrollSource.UserInput && toccata

        override fun onPreScroll(available: Offset, source: NestedScrollSource) =
            if (colDito(source) && aMeta) Offset(0f, muovi(available.y)) else Offset.Zero

        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset =
            if (colDito(source) && available.y != 0f && lato != 0) Offset(0f, muovi(available.y)) else Offset.Zero

        override suspend fun onPreFling(available: Velocity): Velocity {
            // Portato col dito fino in fondo non è più a metà, ma non è nemmeno dove la navigazione lo crede.
            if (!aMeta && posizione == lato.toFloat()) return Velocity.Zero.also { piano = 0 }
            lascia(available.y)
            return available
        }
    }

    private companion object {
        /** In altezze di schermo al secondo. */
        const val COLPETTO = 0.25f
        const val APPENA = 0.06f
        const val RIPENSAMENTO = 0.01f
    }
}

@Composable
fun rememberSlitta(lato: Int, colFilo: Boolean, alCambio: (Int) -> Unit): Slitta {
    val ambito = rememberCoroutineScope()
    val slitta = remember { Slitta(ambito, lato, alCambio) }
    slitta.colFilo = colFilo
    LaunchedEffect(lato) { if (slitta.lato != lato || slitta.posizione != lato.toFloat()) slitta.vaiA(lato) }
    return slitta
}

@Composable
fun Modifier.trascina(slitta: Slitta, acceso: Boolean) =
    pointerInput(slitta) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            slitta.dito(giu = true)
            try {
                do { val dita = awaitPointerEvent(PointerEventPass.Final).changes } while (dita.any { it.pressed })
            } finally {
                slitta.dito(giu = false)
            }
        }
    }.draggable(rememberDraggableState { slitta.muovi(it) }, Orientation.Vertical, enabled = acceso, onDragStopped = { slitta.lascia(it) }).nestedScroll(slitta.scorrimento)
