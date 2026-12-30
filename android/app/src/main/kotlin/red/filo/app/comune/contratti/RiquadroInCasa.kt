package red.filo.app.comune.contratti

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import kotlinx.coroutines.flow.StateFlow

/**
 * Il riquadro chiesto a parole (6.20): uno solo, vicino alla riga. La casa gli dà lo spazio che avanza a riga, app e barra;
 * se non gli basta non si disegna.
 */
interface RiquadroInCasa {
    enum class Dove { SOPRA, SOTTO }

    /** Nullo: in casa non c'è. */
    val dove: StateFlow<Dove?>

    /** Una cosa lasciata sopra o sotto la riga: solo il riquadro si sposta. */
    fun lasciata(cosa: CosaTrascinabile, dove: Dove)

    /** Se [cosa] è il riquadro: finché lo si trascina, la casa fa vedere dove andrebbe. */
    fun eLui(cosa: CosaTrascinabile): Boolean

    @Composable
    fun Disegno(modifier: Modifier)
}
