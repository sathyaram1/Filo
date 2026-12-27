package red.filo.app.verifica

import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Foglio
import red.filo.app.comune.componenti.RigaDiTesto

private const val VALORE = "4,20 $ su 20 $, fino al 31 dicembre"

// Caratteri ingranditi: due righe con nomi diversi e lo stesso valore. Se vengono identiche, il nome non si legge.
@PreviewTest
@Preview(name = "misura", widthDp = 411, fontScale = 2f)
@Composable
fun VistaSpeso() = Foglio { RigaDiTesto("Speso", valore = VALORE) {} }

@PreviewTest
@Preview(name = "misura", widthDp = 411, fontScale = 2f)
@Composable
fun VistaTetto() = Foglio { RigaDiTesto("Tetto", valore = VALORE) {} }
