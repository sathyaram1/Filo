package red.filo.app.aree.chiedi

import android.Manifest
import androidx.activity.ComponentActivity
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.citando
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pensiero
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.ricerca
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.chiedi.ServerFinto.Companion.trovato
import red.filo.app.aree.chiedi.ServerFinto.Companion.vuoleCercare
import org.json.JSONObject
import red.filo.app.aree.filo.StatoDelFilo
import red.filo.app.comune.Intesa
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.PULITA
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.USA_UNA_CHIAVE
import red.filo.app.comune.contratti.tokenDi

/** Una domanda dalla barra alla risposta, con un server finto: ciò che arriva, ciò che cade, ciò che costa. */
@RunWith(AndroidJUnit4::class)
class DomandeTest {
    @Test
    fun `le parole si leggono appena arrivano, e alla fine resta il conto vero`() = conBanco {
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("Sono ", "le dieci."), uscita = 100, aspetta = resto))
        chiedi("che ore sono")
        aspetta("le prime parole, col resto ancora da arrivare") { risposta() == "Sono " }
        assertFalse((cose().last() as CosaNelFilo.Risposta).finita)
        resto.countDown()
        fermo()
        assertEquals(CosaNelFilo.Risposta("Sono le dieci.", finita = true, domanda = filo().first().id), cose().last())
        assertEquals("1.000 letti e 100 scritti da Opus", 1_000 * 4L + 100 * 20L, speso())
        assertEquals(emptyList<Any>(), aperte())
        assertEquals("claude-opus-5-6", server.richieste.single().getString("model"))
    }

    /** Ogni domanda chiede la memoria di Anthropic: quasi tutto ciò che si paga è scritto o letto da lì, non «nuovo». */
    @Test
    fun `si contano la memoria, le ricerche e il prezzo di Haiku oltre i centomila`() = conBanco {
        suspend fun costa(modello: ModelloClaude, uso: Map<String, Int>, ricerche: Int = 0): Long {
            servizi.impostazioni.scrivi(MODELLO, modello)
            server.poi(pezzi(parole("Va bene."), uscita = 100, uso = uso, ricerche = ricerche))
            val prima = speso()
            chiediEAspetta("domanda ${server.richieste.size}")
            return speso() - prima
        }
        assertEquals(
            200 * 4L + 3_000 * 5L + 50_000 / 5L + 100 * 20L + 2 * 10_000L,
            costa(ModelloClaude.OPUS, mapOf("input_tokens" to 200, "cache_creation_input_tokens" to 3_000, "cache_read_input_tokens" to 50_000), ricerche = 2),
        )
        fun uso(letti: Int) = mapOf("input_tokens" to 1_000, "cache_creation_input_tokens" to 0, "cache_read_input_tokens" to letti)
        assertEquals("centomila in tutto", 1_000 / 10L + 99_000 / 100L + 100 / 2L, costa(ModelloClaude.HAIKU, uso(99_000)))
        assertEquals("oltre", 1_000 / 2L + 100_000 / 20L + 250L, costa(ModelloClaude.HAIKU, uso(100_000)))
        assertTrue("il costo accanto ai modelli: 2,5 caratteri per token", tokenDi("a".repeat(300_000)).diSolito >= 120_000)
        assertTrue("la prenotazione regge anche una tabella di numeri", tokenDi("a".repeat(300_000)).alMassimo >= 300_000 / 1.7 * 1.3)
        assertTrue("in cirillico di più", tokenDi("ж".repeat(1_000)).diSolito > tokenDi("a".repeat(1_000)).diSolito)
    }

    @Test
    fun `un'azione già cominciata non si rifà, nemmeno se il modello la richiede dopo una chiusura`() {
        for (muore in listOf(true, false)) {
            val luce = AzioneContata("accendi_luce", Costo.SI_DISFA, muore = muore)
            fun vuole(id: String) = pezzi(azione("accendi_luce", mapOf("a" to "cucina"), resta = "dire l'ora", id = id), perche = "tool_use")
            conBanco(luce) {
                server.poi(vuole("toolu_1"))
                if (!muore) server.poi(pezzi(parole("Sono le"), cade = true), pezzi(parole("Sono le"), cade = true))
                chiedi("accendi la luce e dimmi l'ora")
                aspetta("che l'azione cominci e tutto si fermi") { luce.fatte.size == 1 && domande.motore.vive.value.isEmpty() }
                spegni()
                server.poi(vuole("toolu_2"))
                val prima = server.richieste.size
                accendi()
                assertTrue(domande.motore.lavora())
                assertEquals("l'app chiusa a metà: $muore", 1, luce.fatte.size)
                assertEquals("il modello l'ha richiesta davvero, e poi ha finito", prima + 2, server.richieste.size)
                assertTrue(risposta().orEmpty(), risposta()!!.endsWith("Va bene."))
                val detto = server.richieste.last().getJSONArray("messages").let { it.getJSONObject(it.length() - 1) }.toString()
                assertTrue(detto, (if (muore) "non si sa se è riuscita" else "Fatto: accendi_luce") in detto)
            }
        }
    }

    @Test
    fun `con una chiave che non ha la ricerca sul web Filo risponde lo stesso, e senza crediti la domanda resta da riprovare`() {
        conBanco {
            server.poi(pezzi(vuoleCercare("uno"), perche = "tool_use"), rifiuto(400, "invalid_request_error"))
            chiediEAspetta("uno")
            assertEquals("Va bene.", risposta())
            assertTrue("e il modello sa che non ha cercato", "Non sono riuscito a cercare sul web" in server.richieste.last().toString())
        }
        conBanco {
            server.poi(pezzi(vuoleCercare("uno"), perche = "tool_use"), rifiuto(402, "billing_error"))
            chiediEAspetta("uno")
            assertEquals("Filo ha finito i crediti · Riprova", sotto()!!.testo)
            server.poi(pezzi(vuoleCercare("uno"), perche = "tool_use"), pezzi(parole("Trovato.")))
            tocca("Riprova")
            assertEquals("riprovando cerca davvero", "Va bene.", risposta())
            assertTrue("Trovato." in server.richieste.last().toString())
        }
    }

    @Test
    fun `la rete cade a metà, la risposta resta e poi continua senza rifare l'azione`() {
        val luce = AzioneContata("accendi_luce", Costo.SI_DISFA)
        conBanco(luce) {
            server.poi(pezzi(azione("accendi_luce", mapOf("a" to "cucina"), resta = "dire l'ora"), perche = "tool_use"), pezzi(parole("Sono le dieci e un qua"), cade = true), pezzi(parole("Sono le dieci"), cade = true))
            chiedi("accendi la luce e dimmi l'ora")
            aspetta("che si interrompa") { sotto()?.testo?.startsWith("si è interrotta") == true }
            assertNull("aspetta la rete: il tocco non fa niente", sotto()!!.alTocco)
            val letto = risposta()!!
            assertTrue(letto, letto.startsWith("Sono le dieci e un"))
            assertFalse("una parola a metà non resta", letto.contains("qua"))
            spegni()
            server.poi(pezzi(parole("quarto.")))
            accendi()
            assertTrue(domande.motore.lavora())
            assertTrue(risposta()!!, risposta()!!.startsWith(letto) && risposta()!!.endsWith(" quarto."))
            assertEquals("una volta sola", 1, luce.fatte.size)
            assertEquals(1, cose().count { it is CosaNelFilo.Risposta })
        }
    }

    @Test
    fun `senza rete la frase aspetta, sopravvive alla chiusura e parte con l'ora in cui è stata scritta`() = conBanco {
        server.rete = false
        servizi.bozza.sopraUnApp = true
        chiediEAspetta("ricordami il latte fra dieci minuti")
        servizi.bozza.sopraUnApp = false
        assertEquals("parte appena c'è rete", sotto()!!.testo)
        chiediEAspetta("questa non la voglio più")
        chiediEAspetta("e il pane")
        servizi.filo.togli(filo().first { (it.cosa as? CosaNelFilo.Domanda)?.testo == "questa non la voglio più" }.id)
        assertTrue("Android sa che c'è da finire", sveglie > 0)
        assertFalse(domande.motore.lavora())
        spegni()
        ora += 2 * 3_600_000
        accendi()
        tornaLaRete()
        aspetta("che partano tutte e due") { server.richieste.size == 2 }
        fermo()
        val prima = server.richieste[0].toString()
        assertTrue(prima, "ore 10:00" in prima && "Adesso: lunedì 14 dicembre 2026, ore 12:00" in prima && "120 minuti fa" in prima)
        assertEquals("chiesta da sopra un'altra app, sa di non vederla", listOf(true, false), server.richieste.map { "Non vedo lo schermo" in it.toString() })
        assertTrue("nell'ordine in cui sono state scritte", "e il pane" in server.richieste[1].toString() && "e il pane" !in prima)
        assertFalse("tolta non parte più", "questa non la voglio" in server.uscito)
        assertEquals(emptyList<Any>(), aperte().filter { it.testo != "questa non la voglio più" })
    }

    /** Il modello può scrivere fra gli argomenti anche quelli che Filo passa solo a sé stesso: non devono arrivare all'azione. */
    @Test
    fun `una frase comune parte senza rete e senza chiave, le parole della riga restano, e un argomento non dichiarato non passa`() {
        val timer = object : Azione {
            val fatte = mutableListOf<JSONObject>()
            override val nome = "timer"
            override val descrizione = "Fa partire un timer"
            override val parametri = listOf(Parametro("minuti", "Quanti minuti", Parametro.Tipo.INTERO))
            override val costo = Costo.DURA
            override suspend fun anteprima(argomenti: JSONObject) = Anteprima("Timer di ${argomenti.getInt("minuti")} minuti", "Avvia", argomenti)
            override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
                fatte += argomenti
                return EsitoAzione.NonRiuscita("Quale orologio?", listOf(Seguito("Il primo", nome, "{}")), daScegliere = true)
            }
        }
        val luce = AzioneContata("luce", Costo.SI_DISFA)
        conBanco(timer, luce) {
            capite["luce"] = Intesa(luce, JSONObject().put("a", "cucina"), sicura = true)
            capite["timer 5"] = Intesa(timer, JSONObject().put("minuti", 5), sicura = true)
            capite["forse un timer"] = Intesa(timer, JSONObject().put("minuti", 9), sicura = false)
            server.rete = false
            servizi.impostazioni.azzera(CHIAVE)
            chiediEAspetta("luce")
            assertEquals(1, luce.fatte.size)
            assertEquals(listOf("luce", "Fatto: luce"), cose().map { (it as? CosaNelFilo.Azione)?.testo ?: (it as CosaNelFilo.Domanda).testo })
            chiediEAspetta("timer 5")
            assertEquals("parte da sé, e si conta da quando l'ha scritta", ora, timer.fatte.single().getLong(SCRITTA))
            val riga = cose().last() as CosaNelFilo.Azione
            assertEquals("Quale orologio?" to listOf("Il primo"), riga.testo to riga.seguiti.map { it.testo })
            assertEquals(emptyList<Any>(), aperte())
            chiediEAspetta("forse un timer")
            assertEquals("ci pensa il modello", 1, timer.fatte.size)

            server.rete = true
            servizi.impostazioni.scrivi(CHIAVE, "chiusa:" + ServerFinto.BUONA.reversed())
            aspetta("che parta quella che aspettava la chiave") { aperte().isEmpty() }
            server.poi(pezzi(azione("luce", mapOf("a" to "sala", "_scelta" to "x")), perche = "tool_use"))
            chiediEAspetta("accendi in sala")
            assertEquals(setOf("a", SCRITTA, PULITA), luce.fatte.last().keys().asSequence().toSet())
        }
    }

    /** In ogni caso la prima mandata è finita, e ciò che riprende dopo va detto di nuovo ad Android. */
    @Test
    fun `una domanda che riprende con un tocco va avanti anche se si esce`() {
        suspend fun Banco.toccaEControlla(voce: String) {
            assertTrue(domande.motore.lavora())
            val prima = sveglie
            tocca(voce)
            assertTrue("Android non sa che c'è da finire", sveglie > prima)
        }
        conBanco {
            server.poi(rifiuto(402, "billing_error"))
            chiediEAspetta("come si spurga una caldaia")
            server.rete = false
            toccaEControlla("")
            assertEquals("parte appena c'è rete", sotto()!!.testo)
        }
        conBanco(AzioneContata("evento", Costo.DURA)) {
            server.poi(pezzi(azione("evento", mapOf("a" to "assemblea"), resta = "dire che tempo farà"), perche = "tool_use"))
            chiediEAspetta("segna l'assemblea e dimmi che tempo farà")
            server.rete = false
            toccaEControlla("Sì")
            assertEquals("manca ancora il resto della risposta", 1, aperte().size)
        }
        conBanco {
            domande.chiave.togli()
            chiediEAspetta("che ore sono a Tokyo")
            copiato = ServerFinto.BUONA
            toccaEControlla("")
            assertEquals("Va bene.", risposta())
        }
    }

    @Test
    fun `messa la chiave da qualunque punto, le domande che la aspettavano partono`() {
        suspend fun Banco.risponde() {
            aspetta("che partano tutte e due") { server.richieste.size == 2 }
            fermo()
            assertEquals(emptyList<Any>(), aperte())
            assertEquals(2, cose().count { it is CosaNelFilo.Risposta && it.copy(domanda = null) == CosaNelFilo.Risposta("Va bene.", finita = true) })
        }
        val punti = listOf<suspend Banco.() -> Unit>({ domande.vociDiPagina().single { it.testo == USA_UNA_CHIAVE }.alTocco() }, { proposte().single { "mi serve la chiave" in it.testo }.alTocco() })
        for (dove in punti) conBanco {
            domande.chiave.togli()
            chiediEAspetta("come si spurga una caldaia")
            chiediEAspetta("e un termosifone")
            copiato = ServerFinto.BUONA
            dove()
            risponde()
        }
        conBanco {
            domande.chiave.togli()
            chiediEAspetta("come si spurga una caldaia")
            chiediEAspetta("e un termosifone")
            copiato = ServerFinto.BUONA
            server.rete = false
            tocca("")
            tornaLaRete()
            risponde()
        }
    }

    @Test
    fun `una domanda tolta dal filo e rimessa parte, se la rete c'è`() {
        suspend fun Banco.togliERimetti(attesa: String, intanto: suspend () -> Unit) {
            val schermo = StatoDelFilo(servizi)
            // Appena nato dimentica ciò che è stato tolto prima.
            delay(200)
            val id = filo().first { it.cosa is CosaNelFilo.Domanda }.id
            schermo.togli(id)
            aspetta("che sia tolta") { cose().isEmpty() && aperte().isEmpty() }
            intanto()
            delay(300)
            schermo.rimetti(id)
            aspetta("che parta") { risposta() == attesa && aperte().isEmpty() }
        }
        conBanco {
            server.rete = false
            chiediEAspetta("ricordami il latte")
            togliERimetti("Va bene.") { tornaLaRete(); delay(300); assertEquals(0, server.richieste.size) }
        }
        // Mentre la risposta arriva: la rete non è mai mancata, e nessuno dirà che è tornata.
        conBanco {
            val resto = CountDownLatch(1)
            server.poi(pezzi(parole("Il latte ", "è in frigo."), aspetta = resto), pezzi(parole("è in frigo.")))
            chiedi("dov'è il latte")
            aspetta("le prime parole") { risposta() != null }
            togliERimetti("Il latte è in frigo.") { resto.countDown(); fermo() }
        }
    }

    @Test
    fun `tolta solo la risposta rimasta a metà, sotto la domanda c'è ancora come andare avanti`() {
        suspend fun Banco.togliLaRisposta() = servizi.filo.togli(filo().last { it.cosa is CosaNelFilo.Risposta }.id)
        val messaggio = AzioneContata("manda_messaggio", Costo.IRREVERSIBILE)
        conBanco(messaggio) {
            server.poi(pezzi(parole("Certo, preparo."), azione("manda_messaggio", mapOf("a" to "A")), perche = "tool_use"))
            chiediEAspetta("scrivi ad A")
            togliLaRisposta()
            tocca("Sì")
            assertEquals(1, messaggio.fatte.size)
        }
        conBanco {
            server.poi(pezzi(parole("Primo passo, secondo passo"), perche = "max_tokens"))
            chiediEAspetta("come si spurga")
            togliLaRisposta()
            tocca("")
            assertEquals("ricomincia da capo, ciò che è stato tolto non torna", "Va bene.", risposta())
            assertFalse("Primo passo" in server.richieste.last().toString())
        }
        conBanco {
            server.poi(pezzi(parole("Primo passo, secondo passo"), cade = true), pezzi(parole("ancora"), cade = true))
            chiediEAspetta("come si spurga")
            togliLaRisposta()
            assertTrue(sotto()!!.testo!!, "rete" in sotto()!!.testo!!)
            tornaLaRete()
            aspetta("che riparta") { risposta() == "Va bene." }
        }
    }

    /** Ciò che Filo aggiunge in fondo alla domanda numero [n]. */
    private fun Banco.note(n: Int) = server.richieste[n].getJSONArray("messages").let { it.getJSONObject(it.length() - 1) }.getJSONArray("content").oggetti().last().getString("text")

    /** Nel filo può non restarne segno: senza quella nota il modello la rifarebbe, magari dopo che l'utente l'ha fermata. */
    @Test
    fun `una domanda di prima non torna al modello come una cosa da fare, comunque si sia chiusa`() {
        val vecchia = "metti un timer di cinque minuti"
        suspend fun Banco.togliL(ultima: (CosaNelFilo) -> Boolean) = servizi.filo.togli(filo().last { ultima(it.cosa) }.id)
        val chiusure = listOf<suspend Banco.() -> Unit>(
            {
                val resto = CountDownLatch(1)
                server.poi(pezzi(parole("Lo metto"), aspetta = resto, dopo = 0))
                chiedi(vecchia)
                aspetta("che sia partita") { server.richieste.size == 1 && sotto()?.voci.orEmpty().any { it.testo == "Ferma" } }
                sotto()!!.voci.single { it.testo == "Ferma" }.alTocco()
                fermo()
                resto.countDown()
                aspetta("che sia ferma") { aperte().isEmpty() && risposta() == null }
            },
            { chiediEAspetta(vecchia); togliL { it is CosaNelFilo.Risposta } },
            {
                server.poi(pezzi(azione("metti_timer", mapOf("a" to "cinque")), perche = "tool_use"))
                chiediEAspetta(vecchia)
                togliL { it is CosaNelFilo.Azione }
            },
        )
        for (chiudi in chiusure) conBanco(AzioneContata("metti_timer", Costo.SI_DISFA)) {
            chiudi()
            assertFalse("una sola non ha niente prima", "Le frasi di prima" in note(0))
            ora += 60_000
            chiediEAspetta("apri le mappe")
            assertTrue("la vecchia parte ancora, come conversazione", vecchia in server.richieste.last().toString())
            assertTrue(note(1), "Le frasi di prima non sono più da fare" in note(1))
        }
    }

    @Test
    fun `la domanda dopo sa che di quella ancora aperta si occupa un'altra risposta`() = conBanco {
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("Lo ", "metto"), aspetta = resto))
        chiedi("metti un timer di cinque minuti")
        aspetta("che la prima sia in corso") { risposta() == "Lo " }
        ora += 1_000
        chiedi("apri le mappe")
        aspetta("che la seconda sia partita") { server.richieste.size == 2 }
        assertTrue(note(1),"si occupa un'altra tua risposta" in note(1) && "metti un timer" in note(1))
        resto.countDown()
        fermo()
        ora += 1_000
        chiediEAspetta("che ore sono")
        assertFalse("finita, non c'è più niente da dire", "un'altra tua risposta" in note(2))
        server.poi(rifiuto(402, "billing_error"))
        ora += 1_000
        chiediEAspetta("chiama Persona Inventata")
        ora += 1_000
        chiediEAspetta("che giorno è")
        assertTrue(note(4), "si occupa un'altra tua risposta" in note(4) && "chiama Persona Inventata" in note(4) && "timer" !in note(4))
    }

    /** Ogni rifiuto, la frase che si legge, e che la domanda resta. */
    @Test
    fun `ogni errore ha la sua frase, senza numeri, e un tocco rimanda la domanda`() {
        val casi = listOf(
            rifiuto(401, "authentication_error") to "La tua chiave non funziona più",
            rifiuto(402, "billing_error") to "Filo ha finito i crediti · Riprova",
            rifiuto(400, "invalid_request_error", "Your credit balance is too low") to "Filo ha finito i crediti · Riprova",
            rifiuto(404, "not_found_error") to "Questo modello non c'è più · Scegline un altro",
            pezzi(perche = "refusal") to "A questo non rispondo · Prova a chiederlo in un altro modo",
            pezzi(parole("Primo passo, secondo pas"), perche = "max_tokens") to "si è fermata a metà · Continua",
        )
        for ((risposta, frase) in casi) conBanco {
            server.poi(risposta)
            chiediEAspetta("come si spurga una caldaia")
            assertEquals(frase, sotto()!!.testo)
            assertEquals("la domanda resta", 1, aperte().size)
            assertFalse("Testo grezzo" in cose().toString())
            when {
                "chiave" in frase -> copiato = "ecco: ${ServerFinto.BUONA}"
                "modello" in frase -> servizi.impostazioni.scrivi(MODELLO, ModelloClaude.SONNET)
            }
            tocca(if ("chiave" in frase) "Cambia chiave" else "")
            if ("Prova a chiederlo" in frase) {
                tocca("")
                assertEquals("torna nella barra una volta sola, da riscrivere", "come si spurga una caldaia", servizi.bozza.contenuto.value.testo)
                chiediEAspetta("che ore sono")
                assertEquals("Va bene.", risposta())
                assertFalse("la frase rifiutata farebbe rifiutare anche questa", "caldaia" in server.richieste.last().toString())
            } else {
                assertTrue(risposta().orEmpty(), risposta()!!.endsWith("Va bene."))
                assertEquals(emptyList<Any>(), aperte())
            }
        }
    }

    @Test
    fun `se il servizio è occupato riprova da solo quando gli viene detto, e dopo un po' lascia Riprova`() = conBanco {
        server.poi(rifiuto(429, "rate_limit_error", fra = 7), rifiuto(529, "overloaded_error"))
        chiediEAspetta("uno")
        assertEquals("Va bene.", risposta())
        assertEquals(listOf(7_000L, 4_000L), dormite.toList())
        assertEquals("un rifiuto non costa", 1_000 * 4L + 20 * 20L, speso())
        server.poi(*Array(5) { rifiuto(529, "overloaded_error") })
        chiediEAspetta("due")
        assertEquals("Non ci sono riuscito · Riprova", sotto()!!.testo)
    }

    @Test
    fun `due domande insieme non superano il tetto, e raggiunto non parte niente nemmeno in sottofondo`() = conBanco {
        servizi.impostazioni.scrivi(TETTO, 1)
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora - 60_000, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 600_000))
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("Prima ", "risposta"), aspetta = resto))
        chiedi("uno")
        aspetta("che la prima sia in corso") { risposta() == "Prima " }
        chiedi("due")
        aspetta("che la seconda si fermi") { sotto()?.testo == "Può superare il tetto di dicembre, 1\u00A0$ · Riprova" }
        assertEquals("la seconda non è partita", 1, server.richieste.size)
        resto.countDown()
        fermo()
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 850_000))
        domande.motore.lavora()
        tocca("")
        assertEquals("né da sola né col tocco", 1, server.richieste.size)
        assertEquals("Speso il tetto di dicembre, 1\u00A0$ · Riprova", sotto()!!.testo)
        assertEquals("Speso il tetto di dicembre, 1\u00A0$ · Alza", proposte().single().testo)
        servizi.impostazioni.scrivi(TETTO, 5)
        delay(50)
        assertFalse("alzato, la riga non lo dice più", proposte().any { "tetto di dicembre," in it.testo })
        tocca("")
        assertEquals("Va bene.", risposta())
        assertEquals(2, server.richieste.size)
    }

    @Test
    fun `se una domanda cara non ci sta il tetto non si dice speso, e la casa smette di parlarne quando Filo risponde`() = conBanco {
        servizi.impostazioni.scrivi(TETTO, 1)
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora - 60_000, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 850_000))
        servizi.impostazioni.scrivi(MODELLO, ModelloClaude.FABLE)
        chiediEAspetta("uno")
        assertEquals("Può superare il tetto di dicembre, 1\u00A0$ · Riprova", sotto()!!.testo)
        val avviso = "Una domanda può superare il tetto di dicembre, 1\u00A0$ · Alza"
        assertEquals(avviso, proposte().single().testo)
        for (perche in listOf(RigaSpesa.DI_NOTTE, RigaSpesa.DEL_FILTRO)) {
            servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora + 1_000, modello = "claude-opus-5-6", perche = perche, ingresso = 1, uscita = 1, microdollari = 1))
        }
        delay(50)
        assertEquals("ciò che Filo rilegge di notte e le notifiche che giudica non sono domande che hanno avuto risposta", avviso, proposte().single().testo)
        assertEquals("né entra nel costo al mese di chi risponde", 850_000L, Cassa(servizi.archivio.spesa(), servizi.impostazioni) { ora }.ultimiGiorni().first().sumOf { it.microdollari })
        servizi.impostazioni.scrivi(MODELLO, ModelloClaude.HAIKU)
        ora += 60_000
        chiediEAspetta("due")
        assertEquals("Va bene.", risposta())
        assertEquals(listOf("Speso 0,85\u00A0$ di 1 a dicembre · Alza"), proposte().map { it.testo })
    }

    @Test
    fun `il mese dopo si riparte da zero, ma una domanda ferma per il tetto aspetta il tocco`() = conBanco {
        servizi.impostazioni.scrivi(TETTO, 1)
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 999_000))
        chiediEAspetta("uno")
        spegni()
        ora += 20L * 24 * 3_600_000
        accendi()
        domande.motore.lavora()
        assertEquals(0, server.richieste.size)
        tocca("")
        assertEquals(1, server.richieste.size)
    }

    @Test
    fun `chi è uscito riceve un avviso solo, con l'inizio della risposta, e chi guarda no`() = conBanco {
        chiediEAspetta("uno")
        assertEquals(emptyList<Any>(), avvisi.toList())
        davanti.value = false
        chiediEAspetta("due")
        assertEquals(listOf(filo().last().id to "Va bene."), avvisi.toList())
        davanti.value = true
        aspetta("che rientrando l'avviso se ne vada") { avvisi.isEmpty() }
    }

    @Test
    fun `chi è uscito sa anche che la risposta non è arrivata o si è fermata, ma non che aspetta la rete`() = conBanco {
        davanti.value = false
        server.poi(*Array(5) { rifiuto(529, "overloaded_error") })
        chiediEAspetta("uno")
        server.poi(pezzi(parole("Primo passo, secondo passo"), perche = "max_tokens"))
        chiediEAspetta("due")
        assertEquals(listOf("Non ci sono riuscito", "La risposta si è fermata a metà"), avvisi.map { it.second })
        server.rete = false
        chiediEAspetta("tre")
        assertEquals("riparte da sola", 2, avvisi.size)
    }

    /** Senza questo permesso da Android 13 l'avviso non compare: si chiede solo qui, quando si è visto a cosa serve. */
    @Test
    fun `dopo una risposta arrivata fuori la casa propone gli avvisi, e il tocco chiede il permesso`() = conBanco {
        suspend fun riga() = proposte().find { it.testo == "Fatti avvisare quando la risposta è pronta" }
        val attivita = Robolectric.buildActivity(ComponentActivity::class.java)
        servizi.permessi.collega(attivita.get())
        attivita.setup()
        chiediEAspetta("uno")
        assertNull(riga())
        davanti.value = false
        chiediEAspetta("due")
        davanti.value = true
        val tocco = servizi.ambito.launch { riga()!!.alTocco() }
        aspetta("la domanda di Android") { shadowOf(attivita.get()).lastRequestedPermission?.requestedPermissions?.toList() == listOf(Manifest.permission.POST_NOTIFICATIONS) }
        attivita.pause().stop().destroy()
        aspetta("che non si chieda due volte") { tocco.isCompleted && riga() == null }
    }

    @Test
    fun `fermata resta ciò che è scritto, tolta dal filo sparisce, e tutte e due si pagano`() {
        for (togli in listOf(false, true)) conBanco {
            val resto = CountDownLatch(1)
            server.poi(pezzi(parole("Prima parte ", "seconda"), aspetta = resto))
            chiedi("raccontami")
            aspetta("le prime parole") { risposta() == "Prima parte " }
            if (togli) servizi.filo.togli(filo().last().id) else sotto()!!.voci.single { it.testo == "Ferma" }.alTocco()
            fermo()
            resto.countDown()
            aspetta("che non resti aperta") { aperte().isEmpty() }
            assertEquals(if (togli) null else "Prima parte", risposta())
            assertTrue("ciò che è stato letto si paga", speso() >= 4_000)
            assertTrue("e il conto è stimato", domande.vociDiPagina()[1].valore.first()!!.startsWith("circa"))
        }
    }

    @Test
    fun `cerca sul web, dice cosa cerca e in fondo mette le fonti`() = conBanco {
        val resto = CountDownLatch(1)
        server.poi(
            pezzi(vuoleCercare("orari museo inventato"), perche = "tool_use"),
            pezzi(ricerca("orari museo inventato"), trovato("https://www.museo.esempio.it/orari"), citando("Dalle nove alle sei.", "https://www.museo.esempio.it/orari"), aspetta = resto, dopo = 3, ricerche = 1),
            pezzi(parole("Apre alle nove.")),
        )
        chiedi("quando apre il museo")
        aspetta("che dica cosa cerca") { sotto()?.testo == "cerco sul web: orari museo inventato" }
        resto.countDown()
        fermo()
        assertTrue("il modello legge ciò che dicono le pagine, e dove", server.richieste.last().toString().let { "Dalle nove alle sei." in it && "museo.esempio.it" in it })
        assertEquals("si pagano le tre chiamate e la ricerca", 3 * (1_000 * 4L + 20 * 20L) + 10_000, speso())
        assertEquals("Apre alle nove.\n\nFonti: [museo.esempio.it](https://www.museo.esempio.it/orari)", risposta())
        val scritta = cose().last() as CosaNelFilo.Risposta
        assertEquals("solo queste si aprono al primo tocco", true to listOf("https://www.museo.esempio.it/orari"), scritta.haLetto to scritta.fonti)
    }

    @Test
    fun `dopo un'azione il modello riceve i suoi pensieri e gli strumenti com'erano`() {
        conBanco(AzioneContata("accendi_luce", Costo.SI_DISFA)) {
            server.poi(pezzi(pensiero("firma-1"), azione("accendi_luce", mapOf("a" to "cucina"), resta = "l'ora"), perche = "tool_use"))
            chiediEAspetta("accendi e dimmi l'ora")
            val (prima, dopo) = server.richieste
            assertEquals(prima.getJSONArray("tools").toString(), dopo.getJSONArray("tools").toString())
            assertEquals(prima.getJSONArray("system").toString(), dopo.getJSONArray("system").toString())
            val messaggi = dopo.getJSONArray("messages")
            assertEquals(prima.getJSONArray("messages").getJSONObject(0).toString(), messaggi.getJSONObject(0).toString())
            val ridati = messaggi.getJSONObject(1).getJSONArray("content")
            assertEquals("firma-1", ridati.getJSONObject(0).getString("signature"))
            assertEquals("cucina", ridati.getJSONObject(1).getJSONObject("input").getString("a"))
            assertEquals("toolu_accendi_luce", messaggi.getJSONObject(2).getJSONArray("content").getJSONObject(0).getString("tool_use_id"))
        }
    }

    @Test
    fun `il menu dice lo speso e quanto costa la domanda, e il modello scelto vale una volta sola`() = conBanco {
        chiediEAspetta("uno")
        servizi.bozza.scrivi("una difficile")
        val menu = domande.menu.first()
        assertEquals("Speso meno di 0,01\u00A0$ di 20 questo mese", menu.spiegazione)
        assertEquals(ModelloClaude.entries.map { it.nome }, menu.voci.map { it.testo.substringBefore("\u00A0·") })
        assertTrue("senza misura un trattino", menu.voci.single { "Haiku" in it.testo }.testo.endsWith("—\u00A0il più veloce"))
        menu.voci.single { "Fable" in it.testo }.alTocco()
        aspetta("la seconda") { server.richieste.size == 2 }
        fermo()
        chiediEAspetta("tre")
        assertEquals(listOf("claude-opus-5-6", "claude-fable-5-2", "claude-opus-5-6"), server.richieste.map { it.getString("model") })
        assertNotNull(risposta())
    }
}
