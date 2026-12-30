package red.filo.app.comune.componenti

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.VoceDiMenu

const val ACCETTO = "Accetto"
const val NON_ORA = "Non ora"

/**
 * Ciò che Filo dichiara prima di un permesso delicato, sopra la schermata da cui lo si è toccato. Va per ultimo dentro
 * [AmbienteFilo]. Le regole del Play Store: resta finché non si risponde, e solo «Accetto» vale come un sì.
 */
@Composable
fun DaDire(permessi: Permessi) {
    val daDire by permessi.daDire.collectAsState()
    val aperta = daDire ?: return
    val no = { aperta.rispondi(false) }
    BackHandler(onBack = no)
    Box(Modifier.fillMaxSize().pointerInput(aperta) { detectTapGestures { no() } })
    Accanto(IN_BASSO) {
        MenuLungo(
            Menu(aperta.dichiarazione.titolo, aperta.dichiarazione.testo, listOf(VoceDiMenu(ACCETTO) { aperta.rispondi(true) }, VoceDiMenu(NON_ORA, no))),
            chiedi = {}, chiudi = {},
        )
    }
}

/** Dove c'è il pollice: [Accanto] non lascia uscire il menu dallo schermo. */
private val IN_BASSO = Rect(0f, 1e6f, 0f, 1e6f)
