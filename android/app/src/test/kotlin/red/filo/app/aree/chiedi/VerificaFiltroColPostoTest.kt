package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.filtro.DaGiudicare
import red.filo.app.aree.filtro.Filtro
import red.filo.app.aree.filtro.Giudice
import red.filo.app.aree.filtro.Guarda
import red.filo.app.aree.filtro.fraseDiConsenso
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.finti.AccessoFinto.Companion.FRA_POCO
import red.filo.app.finti.AccessoFinto.Companion.PICCOLO
import red.filo.app.finti.AreaDelRegistro

/** Il filtro con la strada vera delle domande, con la chiave e col posto. */
@RunWith(AndroidJUnit4::class)
class VerificaFiltroColPostoTest {
    private val verdetto = """{"n":1,"perche":"solo saluti","aspetta":false,"esito":"da_parte","rumore":true,"frase":"ride"}"""
    private val riga = RigaNotifica(
        chiave = "k", pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = "Calcetto", mittente = "Marco Finto", titolo = null, testo = "ahah", coperta = false,
        quando = System.currentTimeMillis(), giorno = "2026-12-13", suonata = true,
    )
    private val voci = listOf(DaGiudicare(riga, null, emptyList()))

    @Test
    fun `con la chiave propria`() = conBanco {
        inPiu = listOf(AreaDelRegistro(), Filtro); spegni(); accendi()
        server.poi(pezzi(parole(verdetto)))
        val g = Giudice(servizi).giudica(voci)
        println("CHIAVE ${g.errore} ${g.verdetti.values.map { it.esito }} ${server.richieste.size}")
        assertNull(g.errore)
        assertEquals(1, g.verdetti.size)
        val c = server.richieste.single().toString()
        println("CORPO-CHIAVE $c".take(900))
        assertTrue(c, "disabled" in c && "haiku" in c)
        assertTrue(servizi.modello.offerti.any { it.id == "HAIKU" })
    }

    @Test
    fun `col posto, pieno e quando resta poco`() = conBanco {
        inPiu = listOf(AreaDelRegistro(), Filtro)
        val posto = colPosto(StatoDelPosto.Dentro(leggera = false, riparte = FRA_POCO))
        server.poi(pezzi(parole(verdetto), chi = "Anthropic"))
        val g = Giudice(servizi).giudica(voci)
        assertNull(g.errore)
        assertEquals(1, g.verdetti.size)
        val c = server.dalPosto.single()
        assertEquals(PICCOLO.id, c.getString("model"))
        assertEquals("disabled", c.getJSONObject("thinking").getString("type"))
        assertEquals("low", c.getJSONObject("output_config").getString("effort"))
        println("CONSENSO ${fraseDiConsenso(200, Filtro.costoDetto(200, servizi.modello.offerti.find { it.id == servizi.impostazioni.leggi(Filtro.MODELLO) }))}")
        println("OFFERTI ${servizi.modello.offerti}")

        posto.stato.value = StatoDelPosto.Dentro(leggera = true, riparte = FRA_POCO, frenata = true)
        val poco = Giudice(servizi).giudica(voci)
        println("POCO ${poco.errore} «${poco.errore?.frase}» partite ${server.dalPosto.size}")
        assertEquals(ErroreModello.LIMITE, poco.errore)
        assertEquals(1, server.dalPosto.size)
        // Una domanda dell'utente intanto riceve risposta.
        chiediEAspetta("che ore sono")
        println("DOMANDA «${risposta()}»")
        server.poi(pezzi(parole(verdetto), chi = "Anthropic"))
        servizi.archivio.notifiche().aggiungi(riga)
        val guarda = Guarda(servizi)
        guarda.comincia(java.time.LocalDate.parse("2026-12-13"))
        aspetta("guardate") { guarda.vista.value?.let { it.esiti != null || it.errore != null } == true }
        println("GUARDA ${guarda.vista.value}")
        assertNull(guarda.vista.value!!.errore)

        // La voce nella pagina di Filo, col filtro acceso.
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        val voce = servizi.aree.vociDiPagina.first { it.testo == Filtro.TITOLO }
        println("VOCE ${voce.valore.first()} / ${voce.stato()} / menu ${voce.menu().size}")
        assertFalse(servizi.modello.offerti.isNotEmpty())
    }

    @Test
    fun `una domanda interrotta tiene sia la voce sia ciò che resta qui`() {
        val d = Dati(aVoce = true, fatti = listOf(Fatto("a", "{}", "Calcetto", riuscita = true, soloQui = true)))
        val o = org.json.JSONObject(d.inTesto())
        assertTrue(o.getBoolean("aVoce") && o.getJSONArray("fatti").getJSONObject(0).getBoolean("soloQui"))
        assertFalse("Calcetto" in d.fatti.single().perIlModello.orEmpty())
    }
}
