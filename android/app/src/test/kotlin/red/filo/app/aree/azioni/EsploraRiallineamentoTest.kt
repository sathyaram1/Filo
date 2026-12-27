package red.filo.app.aree.azioni

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.letta
import red.filo.app.comune.archivio.scritta
import red.filo.app.comune.archivio.CosaScritta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.esegui
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

@RunWith(AndroidJUnit4::class)
class EsploraRiallineamentoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun `r1 un'app aperta con una frase conta fra quelle aperte da Filo`() = runTest {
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
    fun `una riga della casa scritta da main si legge ancora con la sua parola`() {
        val scritta = CosaScritta("azione", "Bussola tolta", """{"azione":"app_in_casa","ricevuta":"x","parola":"Rimetti","annullata":false}""")
        val cosa = CosaNelFilo.Azione("Bussola tolta", Disfa("app_in_casa", "x", RIMETTI))
        assertEquals(cosa, scritta.letta())
        assertEquals(cosa, cosa.scritta().letta())
    }
}
