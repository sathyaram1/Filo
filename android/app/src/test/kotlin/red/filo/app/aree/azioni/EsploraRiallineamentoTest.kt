package red.filo.app.aree.azioni

import android.app.Application
import android.provider.AlarmClock
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.FiloNellArchivio
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.esegui
import red.filo.app.comune.nelFilo
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

@RunWith(AndroidJUnit4::class)
class EsploraRiallineamentoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun `r2 un'app aperta con una frase conta fra quelle aperte da Filo`() = runBlocking {
        app.installa("Bussola")
        Davanti.adesso.value = true
        val finte = AppFinte(listOf(appFinta("Bussola")))
        val servizi = ServiziFinti(app, listOf(AzioniAllOra { 0L }), app = finte)
        val esito = servizi.esegui(servizi.aree.azioni.first { it.nome == "apri_app" }, JSONObject().put("nome", "bussola"), false).esito
        assertEquals("Aperta Bussola", esito.frase)
        Davanti.adesso.value = false
        assertEquals(listOf("aperta finta.bussola"), finte.chieste)
    }

    @Test
    fun `azioni e notifiche insieme nell'archivio vero, dopo un riavvio, e sotto il dito`() {
        app.installa("Orologio", prende = listOf(AlarmClock.ACTION_SET_TIMER, AlarmClock.ACTION_SET_ALARM, AlarmClock.ACTION_SHOW_ALARMS, AlarmClock.ACTION_SHOW_TIMERS).map { filtro(it) }.toTypedArray())
        app.installa("Orologio due", prende = arrayOf(filtro("niente")))
        Davanti.adesso.value = true
        val servizi = ServiziFinti(app, listOf(AzioniAllOra { 1_000_000L }))
        val gruppo = CosaNelFilo.Gruppo("4 notifiche", 4, emptyList(), "2026-12-22", schermata = "notifiche", soloQui = true)
        val aperto = CosaNelFilo.Gruppo("2 cose", 2, listOf("Una"))
        app.deleteDatabase(Archivio.FILE)
        val scritte = runBlocking {
            val timer = servizi.esegui(servizi.aree.azioni.first { it.nome == "metti_timer" }, JSONObject().put("minuti", 20), false).esito.nelFilo("metti_timer")
            val scelta = servizi.esegui(servizi.aree.azioni.first { it.nome == "apri_app" }, JSONObject().put("nome", "nessuna"), false).esito.nelFilo("apri_app")
            Archivio.apri(app).run {
                val filo = FiloNellArchivio(eventi(), { servizi.aree.azioni }) { 500L }
                filo.aggiungi(timer)
                filo.aggiungi(scelta)
                filo.aggiungi(gruppo, quando = 100L)
                filo.aggiungi(aperto)
                close()
            }
            listOf(gruppo, timer, scelta, aperto)
        }
        val lette = runBlocking { Archivio.apri(app).run { FiloNellArchivio(eventi(), { servizi.aree.azioni }).flusso().first().map { it.cosa }.also { close() } } }
        assertEquals(scritte, lette)

        val fatti = mutableListOf<String>()
        val menu = Menu("Titolo", cosa = CosaTrascinabile("x", Allegato.Testo("x")))
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(Bozza(), { nome, argomento -> fatti += "$nome $argomento" }) {
                    Column(Modifier.padding(top = 200.dp)) { lette.forEach { cosa -> MessaggioDelFilo(cosa, menu = menu, alSeguito = { fatti += it.azione + " " + it.testo }) { fatti += "tocco" } } }
                }
            }
        }
        schermo.onNodeWithText("4 notifiche").performClick()
        schermo.onNodeWithText((lette[1] as CosaNelFilo.Azione).testo).performClick()
        schermo.onNodeWithText("Cerca nel negozio").performClick()
        schermo.onNodeWithText("2 cose").performClick()
        schermo.onNodeWithText("Una").assertExists()
        println("FATTI: $fatti")
        assertEquals("notifiche 2026-12-22", fatti[0])
        assertEquals(3, fatti.size)
        schermo.onNodeWithText("4 notifiche").performTouchInput { longClick() }
        schermo.onNodeWithText(CHIEDI_A_FILO).assertDoesNotExist()
    }
}
