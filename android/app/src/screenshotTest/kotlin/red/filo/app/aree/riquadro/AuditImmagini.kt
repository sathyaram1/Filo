package red.filo.app.aree.riquadro

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.tooling.preview.PreviewParameterProvider
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.AspettiInteri
import red.filo.app.aree.casa.DisegnoCasa
import red.filo.app.aree.casa.FotoDelTelefono
import red.filo.app.aree.casa.StatoDellaCasa
import red.filo.app.aree.casa.VistaDellaCasa
import red.filo.app.comune.Area
import red.filo.app.comune.InCalendario
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.RiquadroInCasa
import red.filo.app.comune.contratti.RiquadroInCasa.Dove
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private fun il(testo: String) = LocalDateTime.parse(testo).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

private val Miei = listOf(
    """{"nome":"a","allinea":"sparso","fondo":"velo","righe":[[{"parte":"ora","misura":"grande"},{"parte":"batteria","misura":"grande"},{"parte":"quotazione","di":"BTC","in":"EUR","misura":"grande"}],[{"parte":"testo","testo":"Ricordati di comprare il latte, il pane integrale, due etti di prosciutto cotto e soprattutto le medicine per la nonna che stanno finendo; poi passa in posta entro le 18 a ritirare la raccomandata, grazie"}]]}""",
    """{"nome":"b","allinea":"sinistra","fondo":"bordo","righe":[[{"parte":"passi","passi":["Chiudere il gas e l'acqua prima di uscire di casa, controllando anche il rubinetto del balcone","Passaporti","Biglietti","Caricatori","Medicine","Chiavi della macchina","Costumi","Crema solare"]}]]}""",
    """{"nome":"c","allinea":"destra","fondo":"nessuno","righe":[[{"parte":"testo","misura":"enorme","testo":"Chiama la nonna appena torni dal lavoro"}],[{"parte":"conto","misura":"grande","colore":"accento","verso":"2026-12-31T18:30","nome":"Discorso di fine anno"}]]}""",
    """{"nome":"d","allinea":"centro","fondo":"velo","righe":[[{"parte":"impegno","quanti":3,"misura":"grande"}],[{"parte":"data","misura":"grande","colore":"accento"},{"parte":"ora","fuso":"America/Los_Angeles","citta":"Los Angeles","misura":"piccola"}]]}""",
).map(::leggiDescrizione)

private val Quando = Istante(
    il("2026-12-30T10:20"),
    eventi = listOf(
        InCalendario(1, "Dentista", il("2026-12-30T16:30"), il("2026-12-30T17:00"), false, "via Roma 44", false),
        InCalendario(2, "Riunione straordinaria di condominio con l'amministratore nuovo e i tecnici della caldaia, terza convocazione", il("2027-01-04T21:00"), il("2027-01-04T22:00"), false, "piazza San Giovanni in Laterano 114, interno 7, citofonare portineria", false),
        InCalendario(3, "🎂 Compleanno Zoë — שלום", il("2027-01-05T00:00"), il("2027-01-06T00:00"), true, null, false),
    ),
    batteria = 7, inCarica = true,
)

private class DaGuardare(val d: Descrizione) : RiquadroInCasa {
    override val dove = MutableStateFlow<Dove?>(Dove.SOPRA)
    override fun lasciata(cosa: CosaTrascinabile, dove: Dove) = Unit
    override fun eLui(cosa: CosaTrascinabile) = false
    @Composable override fun Disegno(modifier: Modifier) = DisegnoRiquadro(d, Quando, modifier)
}

class QualiMiei : PreviewParameterProvider<Int> { override val values = Miei.indices.asSequence() }

@PreviewTest
@AspettiInteri
@Composable
fun AuditRiquadri(@PreviewParameter(QualiMiei::class) quale: Int) {
    val contesto = LocalContext.current
    val quattro = remember { listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) } }
    val casa = remember {
        val area = object : Area { override val nome = "riquadro"; override fun riquadro(servizi: Servizi) = DaGuardare(Miei[quale]) }
        StatoDellaCasa(ServiziFinti(contesto, listOf(area), app = AppFinte(quattro)))
    }
    FotoDelTelefono { scuro -> AmbienteFilo(casa.servizi.bozza, sfondo = null) { DisegnoCasa(casa, VistaDellaCasa(quattro, null), scuro) } }
}
