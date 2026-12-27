package red.filo.app.aree.casa

import android.content.res.Configuration.UI_MODE_NIGHT_NO
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import com.android.tools.screenshot.PreviewTest
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Tema
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

// Si copia in `android/app/src/screenshotTest/kotlin/red/filo/app/aree/casa/Giro1Immagini.kt`, poi `npm run android:immagini`.
// L'elenco si prepara fuori dal disegno, e in un'immagine ferma non arriva: per vederlo, solo per la prova, in
// `SopraLaCasa` il valore di partenza di `produceState` diventa `vista.tutte?.let { inOrdine(it) }`.

private val Quattro = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
private const val PASSO = "Fai vedere a Filo quali app usi"

@Preview(name = "360", widthDp = 360, heightDp = 640, uiMode = UI_MODE_NIGHT_NO)
@Preview(name = "411", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_NO)
@Preview(name = "411-medio", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_NO, fontScale = 1.3f)
@Preview(name = "411-grande", widthDp = 411, heightDp = 891, uiMode = UI_MODE_NIGHT_NO, fontScale = 2f)
annotation class Misure

private val ColFilo = object : Area {
    override val nome = "finta"
    override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) {
        Column(Modifier.fillMaxSize(), Arrangement.Bottom) { repeat(12) { BasicText("Riga $it del filo, una cosa successa ieri", style = Tema.testo) } }
    })
}

@Composable
private fun Prova(riga: String, aperta: String = Navigazione.CASA) {
    val contesto = LocalContext.current
    val casa = remember { StatoDellaCasa(ServiziFinti(contesto, listOf(ColFilo), app = AppFinte(Quattro)).apply { navigazione.apri(aperta) }) }
    val tutte = Quattro + List(60) { appFinta("${'A' + it % 26} app $it") }
    Box(Modifier.fillMaxSize().background(Color(0xFF506070))) {
        AmbienteFilo(casa.servizi.bozza, sfondo = null) { DisegnoCasa(casa, VistaDellaCasa(Quattro, NellaRiga(riga), tutte), sfondoScuro = true) }
    }
}

/** Sotto le righe si leggono ancora la riga della casa, le quattro icone e i loro nomi. */
@PreviewTest
@Misure
@Composable
fun GiroUnoFiloAperto() = Prova(PASSO, Navigazione.FILO)

@PreviewTest
@Misure
@Composable
fun GiroUnoElencoAperto() = Prova(PASSO, Navigazione.TUTTE_LE_APP)

/** «Tocca per continuare» manca a 360 punti di larghezza, e a 411 coi caratteri appena ingranditi. */
@PreviewTest
@Misure
@Composable
fun GiroQuattroSpiegazione() = Prova("Così in casa trovi le app giuste per ogni ora. Senza, tutto funziona come adesso. Tocca per continuare")
