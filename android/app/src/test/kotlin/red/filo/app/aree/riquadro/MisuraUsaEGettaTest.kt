package red.filo.app.aree.chiedi

import androidx.activity.compose.setContent
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.AREE
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.casa.SenzaAree
import red.filo.app.aree.riquadro.Riquadro
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private val DOVE = File("/tmp/claude-0/-home-user/f5944509-dcfc-51a3-acd2-35d5dd904f99/scratchpad")

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class MisuraUsaEGettaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun corpi() = conBanco {
        spegni()
        inPiu = AREE.filter { it.nome !in setOf("chiedi", "condividere", "ingresso") }
        accendi()
        listOf(
            "mettimi il prossimo impegno in casa", "ora grande e meteo", "quanti passi ho fatto oggi, mettilo in casa", "togli il riquadro dalla schermata", "vorrei vedere sempre quanto manca al 14 agosto",
            "che tempo fa a Lodi?", "sono libero domani?", "ricordami di chiamare la nonna alle 18",
        ).forEachIndexed { n, frase ->
            server.poi(pezzi(parole("Va bene.")))
            chiediEAspetta(frase)
            DOVE.resolve("corpo-$n.json").writeText(server.richieste.last().toString())
            ora += 1_000
        }
    }

    @Test
    fun tempi() {
        val app = List(4) { appFinta("App $it") }
        val righe = listOf("senza" to "", "con" to """{"nome":"P","righe":[[{"parte":"ora","misura":"enorme","secondi":true}],[{"parte":"data"},{"parte":"batteria"}],[{"parte":"meteo","citta":"Lodi","lat":45.3,"lon":9.5}],[{"parte":"testo","testo":"Ciao"}]]}""").associate { (nome, d) ->
            val servizi = ServiziFinti(schermo.activity.application, listOf(Casa, Riquadro), app = AppFinte(app, app.map { it.pacchetto }))
            servizi.impostazioni.scrivi(Riquadro.DESCRIZIONE, d)
            val casa = Casa.schermate(servizi).single()
            nome to List(31) {
                schermo.runOnUiThread { schermo.activity.setContent {} }
                schermo.waitForIdle()
                val da = System.nanoTime()
                schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
                schermo.waitForIdle()
                (System.nanoTime() - da) / 1_000_000.0
            }.drop(10).sorted()[10]
        }
        DOVE.resolve("tempi.txt").writeText("$righe")
    }
}
