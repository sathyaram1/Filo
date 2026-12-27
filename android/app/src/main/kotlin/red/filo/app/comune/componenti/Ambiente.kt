package red.filo.app.comune.componenti

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Argomenti
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.SenzaArgomenti

/**
 * Ciò che le schermate hanno in comune: un menu della pressione lunga alla volta, e una cosa alla volta sotto il dito. Le
 * coordinate sono quelle di [AmbienteFilo]. [naviga]: apre una schermata per nome, col suo argomento.
 */
@Stable
<<<<<<< origin/main
class Ambiente(private val bozza: Bozza, internal val naviga: (String, String?) -> Unit = { _, _ -> }) {
=======
class Ambiente(internal val bozza: Bozza, internal val argomenti: Argomenti = SenzaArgomenti) {
>>>>>>> cfd36e950a849af1339e3a742141de4c24a37239
    internal data class Aperto(val menu: Menu, val accanto: Rect)

    internal var menu by mutableStateOf<Aperto?>(null)
        private set
    var cosa by mutableStateOf<CosaTrascinabile?>(null)
        private set
    internal var dito by mutableStateOf(Offset.Zero)
        private set
    private val bersagli = mutableStateMapOf<Any, Bersaglio>()

    internal data class Bersaglio(val dove: Rect, val accetta: (CosaTrascinabile) -> Unit)

    fun apri(menu: Menu, accanto: Rect) {
        this.menu = Aperto(menu, accanto)
    }

    fun chiudiMenu() {
        menu = null
    }

    /** «Chiedi a Filo», e la stessa cosa lasciata sulla barra. */
    fun chiedi(cosa: CosaTrascinabile) = bozza.allega(cosa.allegato)

    internal fun prendi(cosa: CosaTrascinabile, dove: Offset) {
        menu = null
        dito = dove
        this.cosa = cosa
    }

    internal fun muovi(dove: Offset) {
        dito = dove
    }

    /** Lasciata fuori da ogni bersaglio non succede niente, e la cosa resta dov'era. */
    internal fun lascia(riuscita: Boolean) {
        val presa = cosa ?: return
        cosa = null
        if (riuscita) bersagli.values.filter { dito in it.dove }.minByOrNull { it.dove.width * it.dove.height }?.accetta?.invoke(presa)
    }

    internal fun sopra(chi: Any) = cosa != null && bersagli[chi]?.dove?.contains(dito) == true

    internal fun bersaglio(chi: Any, bersaglio: Bersaglio?) {
        if (bersaglio == null) bersagli.remove(chi) else bersagli[chi] = bersaglio
    }
}

val LocalAmbiente = staticCompositionLocalOf<Ambiente> { error("Fuori da AmbienteFilo") }

/** Attorno a ogni schermata: tiene il menu aperto e ciò che si sta trascinando sopra tutto il resto. [sfondo] nullo: dietro si vede la finestra. */
@Composable
<<<<<<< origin/main
fun AmbienteFilo(bozza: Bozza, naviga: (String, String?) -> Unit = { _, _ -> }, sfondo: Color? = Tema.sfondo, contenuto: @Composable () -> Unit) {
    val ambiente = remember(bozza) { Ambiente(bozza, naviga) }
=======
fun AmbienteFilo(bozza: Bozza, argomenti: Argomenti = SenzaArgomenti, contenuto: @Composable () -> Unit) {
    val ambiente = remember(bozza, argomenti) { Ambiente(bozza, argomenti) }
>>>>>>> cfd36e950a849af1339e3a742141de4c24a37239
    CompositionLocalProvider(LocalAmbiente provides ambiente) {
        Box(Modifier.fillMaxSize().background(sfondo ?: Color.Transparent)) {
            contenuto()
            ambiente.menu?.let { aperto ->
                BackHandler(onBack = ambiente::chiudiMenu)
                Box(Modifier.fillMaxSize().pointerInput(Unit) { detectTapGestures { ambiente.chiudiMenu() } })
                Accanto(aperto.accanto) { MenuLungo(aperto.menu, ambiente::chiedi, ambiente::chiudiMenu) }
            }
            ambiente.cosa?.let { cosa ->
                BasicText(
                    cosa.nome,
                    Modifier.offset { IntOffset(ambiente.dito.x.roundToInt(), ambiente.dito.y.roundToInt()) }
                        .graphicsLayer { translationX = -size.width / 2; translationY = -size.height - 24.dp.toPx() }
                        .clearAndSetSemantics {},
                    style = Tema.testo.copy(color = Tema.accento),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Il menu sopra la cosa premuta, o sotto se sopra non ci sta; mai dietro la tastiera o le barre di Android. */
@Composable
private fun Accanto(cosa: Rect, contenuto: @Composable () -> Unit) {
    val coperto = WindowInsets.safeDrawing
    Layout(contenuto) { figli, spazio ->
        val margine = 8.dp.roundToPx()
        val sinistra = coperto.getLeft(this, layoutDirection) + margine
        val destra = spazio.maxWidth - coperto.getRight(this, layoutDirection) - margine
        val cima = coperto.getTop(this) + margine
        val fondo = spazio.maxHeight - coperto.getBottom(this) - margine
        val menu = figli.single().measure(Constraints(maxWidth = (destra - sinistra).coerceAtLeast(0), maxHeight = (fondo - cima).coerceAtLeast(0)))
        val sopra = cosa.top.roundToInt() - menu.height - margine
        val y = if (sopra >= cima) sopra else cosa.bottom.roundToInt() + margine
        layout(spazio.maxWidth, spazio.maxHeight) {
            menu.place(
                cosa.left.roundToInt().coerceIn(sinistra, maxOf(sinistra, destra - menu.width)),
                y.coerceIn(cima, maxOf(cima, fondo - menu.height)),
            )
        }
    }
}

/** Un posto dove si può lasciare ciò che si trascina. Fra due sovrapposti riceve il più piccolo. → se ci si sta sopra adesso. */
@Composable
fun riceve(accetta: (CosaTrascinabile) -> Unit): Pair<Modifier, Boolean> {
    val ambiente = LocalAmbiente.current
    val chi = remember { Any() }
    val adesso by rememberUpdatedState(accetta)
    DisposableEffect(ambiente) { onDispose { ambiente.bersaglio(chi, null) } }
    return Modifier.onGloballyPositioned { dove -> ambiente.bersaglio(chi, Ambiente.Bersaglio(dove.boundsInRoot()) { adesso(it) }) } to ambiente.sopra(chi)
}
