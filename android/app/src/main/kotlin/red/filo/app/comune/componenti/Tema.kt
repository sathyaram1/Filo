package red.filo.app.comune.componenti

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import red.filo.app.R

/**
 * Colori, carattere e misure di Filo. I colori stanno in res/values/colors.xml e seguono il tema del telefono; il carattere
 * è quello del sistema, come sul PC. Le misure di testo sono in sp: chi ha ingrandito i caratteri li ritrova grandi.
 */
object Tema {
    val sfondo: Color @Composable @ReadOnlyComposable get() = colorResource(R.color.sfondo)
    val coloreTesto: Color @Composable @ReadOnlyComposable get() = colorResource(R.color.testo)
    val coloreTenue: Color @Composable @ReadOnlyComposable get() = colorResource(R.color.testo_tenue)

    /** Il fondo della barra, l'unico pieno di tutta l'app. */
    val pieno: Color @Composable @ReadOnlyComposable get() = colorResource(R.color.pieno)
    val bordo: Color @Composable @ReadOnlyComposable get() = colorResource(R.color.bordo)
    val accento: Color @Composable @ReadOnlyComposable get() = colorResource(R.color.accento)

    val testo: TextStyle
        @Composable @ReadOnlyComposable get() = TextStyle(coloreTesto, 17.sp, fontFamily = FontFamily.Default, lineHeight = 23.sp)
    val testoTenue: TextStyle
        @Composable @ReadOnlyComposable get() = testo.copy(color = coloreTenue, fontSize = 14.sp, lineHeight = 19.sp)

    /** Le parole che si toccano dentro un'altra cosa: «Annulla». */
    val testoComando: TextStyle
        @Composable @ReadOnlyComposable get() = testo.copy(color = accento, fontWeight = FontWeight.SemiBold)

    /** Un polpastrello: niente di toccabile è più basso o più stretto. */
    val polpastrello = 48.dp
    val riga = 56.dp
    val margine = 16.dp
    val raggio = 10.dp

    const val VELO_ACCESO = 0.22f
    const val VELO_PREMUTO = 0.10f
}
