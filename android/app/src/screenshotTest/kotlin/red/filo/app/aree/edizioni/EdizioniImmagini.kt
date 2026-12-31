package red.filo.app.aree.edizioni

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import red.filo.app.AspettiInteri
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.Barra
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.menuDelMessaggio
import red.filo.app.comune.componenti.perSegnalare
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Segnalazioni
import red.filo.app.finti.ServiziFinti

private val Risposta = CosaNelFilo.Risposta("Si mangiano tutti quelli rossi, anche crudi.", finita = true)

private object SegnalaNiente : red.filo.app.comune.Area {
    override val nome = "edizioni"
    override fun segnalazioni(servizi: red.filo.app.comune.Servizi) = object : Segnalazioni {
        override suspend fun segnala(risposta: String, domanda: String?, perche: Segnalazioni.Perche) {}
    }
}

@Composable
private fun Premuta(poi: Boolean) {
    val contesto = LocalContext.current
    val bozza = remember { Bozza() }
    val servizi = remember { ServiziFinti(contesto, listOf(SegnalaNiente)) }
    AmbienteFilo(bozza) {
        val ambiente = LocalAmbiente.current
        remember {
            val segnala = servizi.perSegnalare(Risposta, ambiente)!!
            ambiente.apri(menuDelMessaggio(contesto, Risposta, "Oggi, 14:02", {}, segnala = segnala), Rect(40f, 1500f, 1000f, 1700f))
            if (poi) { ambiente.chiudiMenu(); segnala.alTocco() }
        }
        Column(Modifier.fillMaxSize(), Arrangement.Bottom) {
            MessaggioDelFilo(CosaNelFilo.Domanda("Che funghi si mangiano?"))
            MessaggioDelFilo(Risposta)
            Barra(bozza, {}, Modifier.padding(16.dp))
        }
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun MenuDiUnaRisposta() = Premuta(poi = false)

@PreviewTest
@AspettiInteri
@Composable
fun SegnalaUnaRisposta() = Premuta(poi = true)
