package red.filo.app.aree.casa

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.android.tools.screenshot.PreviewTest
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.AspettiInteri
import red.filo.app.aree.ricerca.Comandi
import red.filo.app.aree.ricerca.Elenco
import red.filo.app.aree.ricerca.Motore
import red.filo.app.aree.ricerca.Righe
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Risultati
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private val Voci = listOf("Telefono", "Telegram", "Teams", "Meteo").map { VoceDiRicerca("app", it, TipoDiVoce.APP, it, null, Icona.App("finta"), apri = Apertura.App("finta", it)) }

@PreviewTest
@AspettiInteri
@Composable
fun Giro3Insieme() {
    val contesto = LocalContext.current
    val casa = remember {
        val area = object : Area {
            override val nome = "finta"
            override fun risultati(servizi: Servizi) = object : Risultati {
                override val aperti = MutableStateFlow(true)
                override val chiuse = MutableStateFlow(0)
                @Composable override fun Righe(modifier: Modifier) = Elenco(Righe(Bozza.Contenuto("te"), Motore(Voci).cerca("te")), Comandi(), modifier)
                override fun invio() {}
                override fun fuoco(dentro: Boolean) {}
                override fun mettiDaParte() {}
            }
        }
        StatoDellaCasa(ServiziFinti(contesto, listOf(area), app = AppFinte(emptyList())).apply { bozza.scrivi("te") })
    }
    AmbienteFilo(casa.servizi.bozza, sfondo = null) { DisegnoCasa(casa, VistaDellaCasa(listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }), true) }
}
