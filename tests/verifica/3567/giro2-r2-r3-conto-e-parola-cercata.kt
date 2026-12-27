package red.filo.app.aree.casa

import android.content.Context
import androidx.activity.compose.setContent
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

/** Per girare si copia in android/app/src/test/kotlin/red/filo/app/aree/casa/. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro2ContoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val comuni = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
    private val altra = appFinta("Negozio")

    @Test
    fun `r2 un'app raggiunta da un'altra app non conta come aperta dalla casa`() = runBlocking {
        val telefono = AppFinte(comuni + altra, comuni.map { it.pacchetto })
        val servizi = ServiziFinti(schermo.activity, app = telefono).also { it.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO }
        var ora = 1_800_000_000_000L
        var passaggi = emptyList<Passaggio>()
        val uso = Uso(servizi, { da, a -> passaggi.filter { it.quando in da..a } }, schermo.activity.getSharedPreferences("prova", Context.MODE_PRIVATE)) { ora }
        val inCasa = comuni.map { it.chiaveUso }
        uso.aggiorna(telefono.tutte.value!!)
        // Guarda la casa e non apre niente, poi la riguarda e apre Telefono da lì.
        ora += 60_000
        uso.casaVista(inCasa, inCasa)
        ora += 60_000
        uso.casaVista(inCasa, inCasa)
        ora += 1_000
        uso.apertaDaFilo(comuni[0])
        // Da Telefono passa a Negozio, senza ripassare dalla casa.
        passaggi = listOf(Passaggio(comuni[0].pacchetto, Passaggio.Tipo.DAVANTI, ora + 300), Passaggio(altra.pacchetto, Passaggio.Tipo.DAVANTI, ora + 60_000))
        ora += 120_000
        uso.aggiorna(telefono.tutte.value!!)
        val conto = uso.quanteGiuste().first()
        assertEquals("aperture contate", 1, conto.aperture)
        assertEquals(1, conto.quattro)
    }

    @Test
    fun `r3 la parola con cui si ritrova una frase a metà non diventa un'altra frase a metà`() {
        val servizi = ServiziFinti(schermo.activity, listOf(Casa), app = AppFinte(comuni, comuni.map { it.pacchetto }))
        servizi.aree.avvia()
        val casa = Casa.schermate(servizi).single()
        servizi.bozza.scrivi("chiedi al geometra se serve la planimetria")
        servizi.bozza.mettiDaParte()
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza, sfondo = null) { casa.contenuto(null) } } }
        schermo.waitForIdle()
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("geometra")
        schermo.waitForIdle()
        schermo.onNode(hasText("Lasciata a metà")).performClick()
        schermo.waitForIdle()
        assertEquals("chiedi al geometra se serve la planimetria", servizi.bozza.contenuto.value.testo)
        assertEquals(emptyList<String>(), servizi.bozza.lasciate.value.map { it.contenuto.testo })
    }
}
