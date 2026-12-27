package red.filo.app.verifica

import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Foglio
import red.filo.app.comune.componenti.RigaDiTesto

private const val VALORE = "4,20 $ su 20 $, fino al 31 dicembre"

// Caratteri ingranditi: la stessa riga col nome e senza, e ciò che cambia fra le due è il nome che si legge.
@PreviewTest
@Preview(name = "misura", widthDp = 411, fontScale = 2f)
@Composable
fun VistaColNome() = Foglio { RigaDiTesto("Speso", valore = VALORE) {} }

@PreviewTest
@Preview(name = "misura", widthDp = 411, fontScale = 2f)
@Composable
fun VistaSenzaNome() = Foglio { RigaDiTesto(" ", valore = VALORE) {} }
