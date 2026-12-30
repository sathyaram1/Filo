package red.filo.app.aree.riflessione

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.ServerFinto
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** Verifica #3591 dopo il riallineamento: la notte di main con le domande vere, col posto e con la chiave propria. */
@RunWith(AndroidJUnit4::class)
class NotteColPostoVerificaTest {
    private suspend fun Banco.notte() {
        servizi.ricerca.scrivi("app", listOf(VoceDiRicerca("app", "finta.voltaria/Principale", TipoDiVoce.APP, "Voltaria", apri = Apertura.App("finta.voltaria", "Principale"))))
        Notte(servizi, { ora }).lavora()
    }
    private suspend fun Banco.generale() = Riflessione.vociDiPagina(servizi).first().let { v -> "${v.valore.first()} | ${v.stato()} | ${v.menu().map { it.testo }}" }
    private val fine = """{"fine":true}"""

    @Test
    fun `col posto la notte passa da lui e non parla di dollari`() = conBanco {
        inPiu = listOf(Riflessione)
        colPosto(StatoDelPosto.Dentro(false, ora + 86_400_000))
        server.poi(pezzi(parole(fine), chi = "Anthropic"))
        notte()
        val r = server.dalPosto.single()
        println("NOTTE $r")
        assertEquals("low", r.getJSONObject("output_config").getString("effort"))
        assertEquals("""["anthropic","claude-on-aws"]""", r.getJSONObject("provider").getJSONArray("only").toString())
        assertTrue(server.richieste.isEmpty())
        assertEquals("Acceso | null | []", generale())
        assertEquals(true, servizi.archivio.riflessione().notte(Notte(servizi, { ora }).oggi().toString())?.finita)
    }

    @Test
    fun `quando resta poco la notte non parte e la domanda si`() = conBanco {
        inPiu = listOf(Riflessione)
        colPosto(StatoDelPosto.Dentro(true, ora + 86_400_000))
        notte()
        assertTrue(server.dalPosto.isEmpty())
        assertTrue(servizi.archivio.riflessione().notte(Notte(servizi, { ora }).oggi().toString())?.finita != true)
        chiediEAspetta("che ore sono a Tokyo")
        assertNotNull(risposta())
    }

    @Test
    fun `con la chiave sua la notte va ad Anthropic e il conto e la scelta ci sono`() = conBanco {
        inPiu = listOf(Riflessione)
        spegni(); accendi()
        server.poi(pezzi(parole(fine)))
        notte()
        val r: JSONObject = server.richieste.single()
        assertTrue(!r.has("provider") && server.dalPosto.isEmpty())
        println("CHIAVE ${generale()}")
        assertTrue(generale(), "$" in generale() && "tetto di spesa" in generale() && "Opus" in generale())
        assertTrue(ServerFinto.BUONA !in r.toString())
    }
}
