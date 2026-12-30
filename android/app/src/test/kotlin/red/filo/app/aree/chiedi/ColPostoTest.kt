package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.toList
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.citando
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.chiedi.ServerFinto.Companion.trovato
import red.filo.app.aree.chiedi.ServerFinto.Companion.vuoleCercare
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.AL_COMPLETO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.finti.AccessoFinto
import red.filo.app.finti.AccessoFinto.Companion.FRA_POCO
import red.filo.app.finti.AccessoFinto.Companion.GRANDE
import red.filo.app.finti.AccessoFinto.Companion.PICCOLO

/** Le domande di chi non ha una chiave sua: la strada del posto, e cosa resta quando il posto non c'è. */
@RunWith(AndroidJUnit4::class)
class ColPostoTest {
    private val dentro = StatoDelPosto.Dentro(leggera = false, riparte = FRA_POCO)
    private suspend fun Banco.azioniSotto() = sotto()!!.risposte.map { it.testo }

    @Test
    fun `chi ha un posto riceve risposta, solo da Anthropic e senza ripieghi, e non vede dollari`() = conBanco {
        val posto = colPosto(dentro)
        server.poi(pezzi(parole("Le dieci."), chi = "Anthropic"))
        chiediEAspetta("che ore sono")
        assertEquals("Le dieci.", risposta())
        assertNull(sotto())
        val corpo = server.dalPosto.single()
        assertEquals(GRANDE.id to GRANDE.sforzo, corpo.getString("model") to corpo.getJSONObject("output_config").getString("effort"))
        val chi = corpo.getJSONObject("provider")
        assertEquals("""["Escluso Inventato"]""", chi.getJSONArray("ignore").toString())
        assertEquals(JSONArray(listOf("anthropic", "claude-on-aws")).toString(), chi.getJSONArray("only").toString())
        assertFalse(chi.getBoolean("allow_fallbacks"))
        assertEquals("niente va per la strada di chi paga", 0, server.richieste.size)
        assertEquals(1, posto.consumi)
        assertEquals("non ha speso lui", 0L, speso())
        val menu = domande.menu.first().let { m -> m.spiegazione.orEmpty() + m.voci.joinToString { it.testo } }
        assertTrue(menu, "consuma di più" in menu && "consuma poco" in menu && "$" !in menu)
    }

    @Test
    fun `cercare sul web e gli allegati funzionano anche col posto`() = conBanco {
        colPosto(dentro)
        server.poi(pezzi(vuoleCercare("orari dell'autobus"), perche = "tool_use", chi = "Anthropic"), pezzi(trovato("https://orari.esempio.it"), citando("Alle 7.", "https://orari.esempio.it"), chi = "Anthropic"), pezzi(parole("Parte alle 7."), chi = "Anthropic"))
        chiediEAspetta("a che ora passa l'autobus", Allegato.Testo("la fermata è in via Inventata"))
        assertTrue(risposta(), risposta()!!.startsWith("Parte alle 7."))
        assertEquals(listOf("https://orari.esempio.it"), (cose().last { it is CosaNelFilo.Risposta } as CosaNelFilo.Risposta).fonti)
        assertTrue("via Inventata" in server.dalPosto.first().toString())
        assertTrue("web_search_20260209" in server.dalPosto[1].getJSONArray("tools").toString())
        assertTrue("tutte con le stesse regole", server.dalPosto.all { it.getJSONObject("provider").getJSONArray("only").length() == 2 })
    }

    @Test
    fun `quando resta poco risponde il modello leggero, e ciò che nessuno ha chiesto si ferma`() = conBanco {
        colPosto(StatoDelPosto.Dentro(leggera = true, riparte = FRA_POCO))
        chiediEAspetta("che ore sono")
        assertEquals("Va bene.", risposta())
        assertEquals(PICCOLO.id, server.dalPosto.single().getString("model"))
        val daSola = servizi.modello.chiedi(Richiesta(listOf(Messaggio.DellUtente("prepara una risposta")), "", emptyList(), daSola = true)).toList()
        assertEquals(listOf(Pezzo.Errore(ErroreModello.LIMITE)), daSola)
        assertEquals("non è partita", 1, server.dalPosto.size)
    }

    @Test
    fun `quando sta per restare poco si ferma chi cede, e il filtro va avanti`() = conBanco {
        colPosto(StatoDelPosto.Dentro(leggera = false, riparte = FRA_POCO, quasi = true))
        val filtro = Richiesta(listOf(Messaggio.DellUtente("Pubblicità o no?")), "", emptyList(), daSola = true)
        assertEquals(listOf(Pezzo.Errore(ErroreModello.LIMITE)), servizi.modello.chiedi(filtro.copy(cede = true)).toList())
        assertEquals(Pezzo.Testo("Va bene."), servizi.modello.chiedi(filtro).toList().first())
    }

    @Test
    fun `in lista la domanda resta, dice cosa succede, e quando tocca a lui parte solo se lo vuole`() = conBanco {
        val posto = colPosto(StatoDelPosto.InLista(12))
        chiediEAspetta("a che ora passa l'autobus per l'ospedale")
        assertEquals("$AL_COMPLETO\nsei il 12°", sotto()!!.testo)
        assertEquals(listOf("Avvisami", "Cerca sul web"), azioniSotto())
        tocca("Cerca sul web")
        assertEquals(listOf("a che ora passa l'autobus per l'ospedale"), cercate.toList())
        assertEquals("niente è partito", 0, server.dalPosto.size)

        posto.stato.value = dentro
        fermo()
        assertEquals("può non servire più: aspetta un tocco", 0, server.dalPosto.size)
        assertEquals("Chiedi adesso", azioniSotto().first())
        tocca("Chiedi adesso")
        assertEquals("Va bene.", risposta())
        assertEquals(emptyList<Any>(), aperte())
    }

    @Test
    fun `a settimana finita la risposta a metà resta, si vede che è incompleta, e c'è come andare avanti`() = conBanco {
        val posto = colPosto(dentro)
        // L'ultima parola può essere arrivata a metà, e si toglie.
        server.poi(pezzi(parole("Primo riassunto. Seco"), cade = true, chi = "Anthropic"), rifiuto(402, "billing_error", "Key limit exceeded"))
        chiediEAspetta("riassumi")
        assertEquals("Primo riassunto.", risposta())
        assertEquals("La risposta è incompleta. Per questa settimana ho finito. Riparto lunedì 21 dicembre", sotto()!!.testo)
        assertEquals(listOf("Cerca sul web", "Usa una chiave tua"), azioniSotto())
        tocca("Usa una chiave tua")
        assertEquals(Navigazione.PAGINA_DI_FILO, servizi.navigazione.pila.value.last().schermata)
        assertTrue(posto.stato.value is StatoDelPosto.Finito)
        val quante = server.dalPosto.size
        chiediEAspetta("e la strada?")
        assertEquals("finita, non parte altro", quante, server.dalPosto.size)
    }

    @Test
    fun `una risposta troppo lunga per ciò che resta si accorcia, invece di dire che è finita`() = conBanco {
        colPosto(dentro)
        server.poi(rifiuto(402, "billing_error", "This request requires more credits, or fewer max_tokens. You requested up to 32000 tokens, but can only afford 5,000."))
        chiediEAspetta("riassumi")
        assertEquals("Va bene.", risposta())
        assertEquals(5_000, server.dalPosto.last().getInt("max_tokens"))
    }

    @Test
    fun `una domanda che non sta in ciò che resta lo dice, e il tocco la rimette nella barra per cambiarla`() = conBanco {
        val posto = colPosto(dentro)
        posto.eFinita = false
        server.poi(rifiuto(402, "billing_error", "This request requires more credits, or fewer max_tokens. You requested up to 32000 tokens, but can only afford 12."))
        chiediEAspetta("riassumi questo lungo documento")
        assertEquals("Per questa domanda non basta ciò che restava della settimana. Accorciala o scegli un modello che consuma poco · Cambia la domanda", sotto()!!.testo)
        sotto()!!.alTocco!!()
        aspetta("che torni nella barra") { servizi.bozza.contenuto.value.testo == "riassumi questo lungo documento" }
    }

    @Test
    fun `senza collegamento la domanda parte da sola appena c'è il posto`() = conBanco {
        val posto = colPosto(StatoDelPosto.Irraggiungibile)
        chiediEAspetta("che ore sono")
        assertEquals("Non riesco a collegarmi. La domanda parte appena ci riesco · scritta alle 10:00", sotto()!!.testo)
        assertEquals(listOf("Riprova", "Cerca sul web"), azioniSotto())
        aspetta("che ascolti il posto") { posto.stato.subscriptionCount.value > 0 }
        posto.stato.value = dentro
        aspetta("che parta") { risposta() == "Va bene." }
    }

    @Test
    fun `se risponde chi non doveva si dice nel filo, senza fermare la risposta`() = conBanco {
        val posto = colPosto(dentro)
        server.poi(pezzi(parole("Eccomi."), chi = "Escluso Inventato"))
        chiediEAspetta("ci sei?")
        assertEquals("Eccomi.", risposta())
        assertEquals(listOf<String?>("Escluso Inventato"), posto.visti.toList())
        assertTrue(cose().filterIsInstance<CosaNelFilo.Nota>().any { "«Escluso Inventato», che Filo non usa" in it.testo })
    }

    @Test
    fun `una chiave del posto rifiutata si cambia da sola, e le sue lettere non arrivano da nessuna parte`() = conBanco {
        val posto = colPosto(dentro)
        posto.chiave = "sk-or-v1-" + "chiavescadutainventata"
        posto.nuova = ServerFinto.DEL_POSTO
        chiediEAspetta("che ore sono")
        assertEquals("Va bene.", risposta())
        posto.chiave = "sk-or-v1-" + "chiavescadutainventata"
        posto.nuova = null
        chiediEAspetta("e adesso?")
        val visto = "${cose()} ${aperte()} ${sotto()?.testo} ${proposte().map { it.testo }} $avvisi $detti"
        assertFalse(visto, "sk-or" in visto || "chiavescaduta" in visto)
        assertFalse("la chiave non è affar suo", "chiave" in sotto()!!.testo.orEmpty())
    }

    /** A differenza del PC: la chiave dell'owner non deve occupare un posto di nascosto. */
    @Test
    fun `una chiave propria rifiutata non passa da sola al posto, e un tocco lo usa`() = conBanco {
        inPiu = listOf(object : red.filo.app.comune.Area {
            private val posto = AccessoFinto(dentro, ServerFinto.DEL_POSTO)
            override val nome = "ingresso"
            override fun accesso(servizi: red.filo.app.comune.Servizi) = posto
        })
        spegni()
        accendi()
        chiediEAspetta("uno")
        assertEquals("finché va, risponde lei", 1 to 0, server.richieste.size to server.dalPosto.size)
        server.poi(rifiuto(401, "authentication_error"))
        ora += 1_000
        chiediEAspetta("due")
        assertEquals("La tua chiave non funziona più", sotto()!!.testo)
        assertEquals(listOf("Cambia chiave", "Usa Filo senza chiave"), azioniSotto())
        assertEquals(0, server.dalPosto.size)
        tocca("Usa Filo senza chiave")
        assertEquals("Va bene.", risposta())
        assertEquals(1, server.dalPosto.size)
    }
}
