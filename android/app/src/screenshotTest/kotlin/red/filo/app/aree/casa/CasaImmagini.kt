package red.filo.app.aree.casa

import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.DaDire
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.DaAccettare
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permessi
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.dichiarazione
import red.filo.app.finti.AppFinte
import red.filo.app.finti.PermessiFinti
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private val Quattro = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
private val Lunghi = listOf("Calcolatrice scientifica e finanziaria", "Orari dei treni regionali", "Ordini Forniture", "Posta").mapIndexed { i, nome -> appFinta(nome, lavoro = i == 2) }

/** Una foto che cambia sotto le scritte: strisce chiare e scure, più chiara di giorno e più scura di notte. */
@Composable
private fun FotoDelTelefono(contenuto: @Composable (scuro: Boolean) -> Unit) {
    val scuro = isSystemInDarkTheme()
    val tinte = if (scuro) listOf(Color(0xFF1D2B3A), Color(0xFF5C6F73), Color(0xFF14181C)) else listOf(Color(0xFFDDE7EC), Color(0xFF9FB4A4), Color(0xFFF4EBDD))
    Box(
        Modifier.fillMaxSize().background(Brush.verticalGradient(tinte)).drawBehind {
            repeat(14) { i -> drawCircle(tinte[(i + 1) % 3].copy(alpha = 0.7f), radius = size.width / 7, center = Offset(size.width * (i * 37 % 100) / 100f, size.height * (0.5f + (i * 13 % 50) / 100f))) }
        },
    ) { contenuto(scuro) }
}

@Composable
private fun InCasa(quattro: List<AppInstallata?>, riga: NellaRiga? = null, sopra: @Composable () -> Unit = {}) {
    val contesto = LocalContext.current
    val casa = remember { StatoDellaCasa(ServiziFinti(contesto, app = AppFinte(Quattro))) }
    FotoDelTelefono { scuro -> AmbienteFilo(casa.servizi.bozza, sfondo = null) { DisegnoCasa(casa, VistaDellaCasa(quattro, riga), scuro); sopra() } }
}

/** La dichiarazione più lunga, sopra la riga che l'ha aperta: coi caratteri al doppio si legge scorrendo. */
@PreviewTest
@AspettiInteri
@Composable
fun PrimaDiUnPermesso() = InCasa(Quattro, NellaRiga(Permesso.NOTIFICHE.motivo)) {
    val cosa = Permesso.NOTIFICHE.dichiarazione!!.let { it.copy(testo = "${it.testo}\n\n${Permesso.NOTIFICHE.guida}.") }
    DaDire(remember { object : Permessi by PermessiFinti() { override val daDire = MutableStateFlow<DaAccettare?>(DaAccettare(cosa) {}) } })
}

@PreviewTest
@AspettiInteri
@Composable
fun CasaVuota() = InCasa(Quattro)

@PreviewTest
@AspettiInteri
@Composable
fun CasaConLaRiga() = InCasa(Quattro, NellaRiga(Permesso.USO_DELLE_APP.motivo))

/** La frase più lunga che la riga dice: deve leggersi fino ad «Apri» anche nella più stretta. */
@PreviewTest
@AspettiInteri
@Composable
fun CasaConLaRigaPiuLunga() = InCasa(Quattro, NellaRiga("Tocca i tre puntini in alto a destra, poi «Consenti impostazioni con restrizioni» · Apri"))

@PreviewTest
@AspettiInteri
@Composable
fun CasaConNomiLunghi() = InCasa(Lunghi.take(3) + null, NellaRiga("Calcolatrice scie… ora sta qui · Rimetti"))

@PreviewTest
@AspettiInteri
@Composable
fun CasaTutteLeApp() {
    val elenco = remember { inOrdine(Quattro + Lunghi + ('A'..'Z').map { appFinta("$it, app inventata") } + appFinta("Posta", lavoro = true) + appFinta("3 per te")) }
    val bozza = remember { Bozza() }
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize().background(Tema.sfondo)) {
            Box(Modifier.weight(1f)) { TutteLeApp(elenco, rememberLazyListState(), { app, _ -> Menu(app.nome) }, { emptyList() }) {} }
            Barra(bozza, {}, Modifier.padding(horizontal = 12.dp).padding(top = 4.dp, bottom = 8.dp))
        }
    }
}
