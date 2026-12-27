package red.filo.app.verifica

import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import com.android.tools.screenshot.PreviewTest
import red.filo.app.Foglio
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.CosaNelFilo

// Un'immagine è alta quanto il messaggio: è lì che si misura, perché Robolectric non ha i caratteri veri.
@PreviewTest
@Preview(name = "misura", widthDp = 411)
@Composable
fun VistaNota() = Foglio { MessaggioDelFilo(CosaNelFilo.Nota("Ho tolto il suono a Calcetto")) }

@PreviewTest
@Preview(name = "misura", widthDp = 411)
@Composable
fun VistaDomanda() = Foglio { MessaggioDelFilo(CosaNelFilo.Domanda("Che ore sono?")) }

@PreviewTest
@Preview(name = "misura", widthDp = 411)
@Composable
fun VistaRisposta() = Foglio { MessaggioDelFilo(CosaNelFilo.Risposta("Sono le dieci", finita = true)) }
