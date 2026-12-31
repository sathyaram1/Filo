package red.filo.app.aree.ingresso

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLog
import red.filo.app.aree.ingresso.ServerDeiPosti.Companion.CHIAVE
import red.filo.app.aree.ingresso.ServerDeiPosti.Companion.INVITO
import red.filo.app.aree.ingresso.ServerDeiPosti.Companion.NUOVA
import red.filo.app.comune.Navigazione
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.ADESSO_POSSO
import red.filo.app.comune.contratti.AL_COMPLETO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.SOSPESO
import red.filo.app.comune.contratti.StatoDelPosto

private const val UN_GIORNO = 24 * 3_600_000L
private const val OPUS = "anthropic/claude-opus-5.6"

/** Un telefono senza chiave, dal primo avvio in poi, con un server finto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class PostoTest {
    private suspend fun BancoDelPosto.dentro() = aspetta("il posto") { posto.stato.value is StatoDelPosto.Dentro }
    private suspend fun BancoDelPosto.inLista() = aspetta("la lista") { posto.stato.value is StatoDelPosto.InLista }

    @Test
    fun `chi apre Filo la prima volta ha un posto senza toccare niente, e legge quanto ha usato`() = conPosto {
        apri()
        dentro()
        assertEquals(CHIAVE, posto.chiave())
        assertEquals("telefono", server.chiamate.first().second.getString("tipo"))
        aspetta("la settimana letta") { settimana() == "Usato il 40% · riparte lunedì" }
        assertEquals("nessuna notizia da dare", emptyList<Any>(), riga())
        assertFalse("con un posto l'invito non serve", "Ho un invito" in voci())
        assertFalse(sottofondo)
        val detto = (capisci("quanto mi resta?")!!.azione.esegui(org.json.JSONObject()) as EsitoAzione.Fatta).frase
        assertEquals("Usato il 40% · riparte lunedì", detto)
        assertEquals("un posto solo", 1, server.quante("walletRedeem"))
    }

    @Test
    fun `al completo si entra in lista, e quando tocca a lui Filo lo dice una volta e porta alla domanda rimasta`() = conPosto {
        server.pieno = true
        apri()
        inLista()
        assertEquals("In attesa di un posto · sei il 12°", settimana())
        assertEquals(listOf(AL_COMPLETO), riga().map { it.testo })
        aspetta("che ricontrolli anche da chiuso") { sottofondo }
        riga().single().alTocco()
        assertEquals(Navigazione.PAGINA_DI_FILO, servizi.navigazione.pila.value.last().schermata)
        assertEquals("detta una volta basta", emptyList<Any>(), riga())

        server.posizione = 3
        aspetta("la posizione nuova") { ricontrolla(); settimana() == "In attesa di un posto · sei il 3°" }

        domande.senzaRisposta.value = listOf(7L)
        davanti.value = false
        server.toccaALui()
        ricontrolla()
        dentro()
        assertEquals("l'avviso porta alla domanda", listOf<Long?>(7L), avvisi)
        assertEquals(ADESSO_POSSO, riga().single().testo)
        riga().single().alTocco()
        assertEquals("7", servizi.navigazione.pila.value.last().argomento)
        assertEquals(emptyList<Any>(), riga())
        aspetta("che smetta di ricontrollare da chiuso") { !sottofondo }
        ricontrolla()
        assertEquals("un avviso solo", 1, avvisi.size)
    }

    @Test
    fun `l'invito salta la fila, uno che non va lascia in lista allo stesso posto, e chi è dentro non lo consuma`() = conPosto {
        server.pieno = true
        server.buoni += INVITO
        server.esauriti += "WXYZ6789"
        apri()
        inLista()
        assertEquals(EsitoInvito.NON_VALE_PIU, posto.entra(listOf("WXYZ6789"), nellaRiga = true))
        assertEquals("Questo invito non è più valido · Incolla un altro invito", riga().first().testo)
        assertEquals(EsitoInvito.NON_LO_CONOSCO, posto.entra(listOf("HJKM2222"), nellaRiga = true))
        assertEquals(StatoDelPosto.InLista(12), posto.stato.value)

        // «Incolla un altro invito», col messaggio intero fra le cose copiate.
        copiato = "Ciao! Ecco il tuo invito a Filo: https://filo.red/i/ABCD-2345 fammi sapere"
        riga().first().alTocco()
        dentro()
        assertEquals("Sei dentro", riga().first().testo)
        assertEquals("salta la fila: non è il posto che aspettava", listOf("Sei dentro"), riga().map { it.testo })
        server.buoni += "PQRS5678"
        assertEquals(EsitoInvito.GIA_DENTRO, posto.entra(listOf("PQRS5678"), nellaRiga = true))
        assertTrue("resta buono per un altro", "PQRS5678" in server.buoni)
    }

    @Test
    fun `il link toccato prima di installare Filo vale lo stesso, e un invito dato senza rete si usa appena torna`() {
        conPosto {
            server.pieno = true
            server.buoni += INVITO
            server.linkGiaToccato = INVITO
            apri()
            dentro()
        }
        conPosto {
            server.pieno = true
            server.buoni += INVITO
            server.rete = false
            apri()
            aspetta("che si accorga") { posto.stato.value is StatoDelPosto.Irraggiungibile }
            assertEquals(EsitoInvito.SENZA_RETE, posto.entra(listOf(INVITO), nellaRiga = true))
            server.rete = true
            aspetta("che ascolti la rete") { rete.subscriptionCount.value > 0 }
            rete.emit(Unit)
            dentro()
            assertEquals("Sei dentro", riga().first().testo)
        }
    }

    /** Il link che apre Filo la prima volta arriva quando Filo sta già chiedendo il posto da solo. */
    @Test
    fun `un invito che arriva mentre Filo sta già chiedendo il posto si usa, e se non vale lo si legge`() {
        fun arriva(invito: String, atteso: EsitoInvito) = conPosto {
            val chiesto = CountDownLatch(1)
            val rispondi = CountDownLatch(1)
            server.pieno = true
            server.buoni += INVITO
            server.esauriti += "WXYZ6789"
            server.mentreRisponde = { if (it.isEmpty()) { chiesto.countDown(); rispondi.await(10, TimeUnit.SECONDS) } }
            apri()
            aspetta("la prima richiesta") { chiesto.count == 0L }
            coroutineScope {
                val esito = async { posto.entra(listOf(invito), nellaRiga = true) }
                aspetta("che l'invito sia in coda") { invito in posto.ricordo.value.inviti }
                rispondi.countDown()
                assertEquals(atteso, esito.await())
            }
            assertEquals(atteso == EsitoInvito.DENTRO, posto.stato.value is StatoDelPosto.Dentro)
            assertTrue(riga().first().testo.startsWith(atteso.frase))
        }
        arriva(INVITO, EsitoInvito.DENTRO)
        arriva("WXYZ6789", EsitoInvito.NON_VALE_PIU)
    }

    @Test
    fun `su una rete lenta, quando l'invito è valso Filo non dice più che non si collega`() = conPosto(pazienza = 200) {
        server.pieno = true
        server.buoni += INVITO
        server.mentreRisponde = { Thread.sleep(600) }
        assertEquals(EsitoInvito.SENZA_RETE, posto.entra(listOf(INVITO), nellaRiga = true))
        aspetta("la frase vera") { riga().single().testo == "Sei dentro" }
    }

    @Test
    fun `la chiave propria si mette da parte solo se l'invito è valso`() = conPosto(conChiaveTua = true) {
        server.pieno = true
        server.esauriti += "WXYZ6789"
        server.buoni += INVITO
        apri()
        suspend fun usa(invito: String): String {
            posto.entra(listOf(invito), nellaRiga = true)
            riga().single().alTocco()
            return riga().single().testo
        }
        assertEquals("Questo invito non è più valido · Incolla un altro invito", usa("WXYZ6789"))
        server.rete = false
        assertEquals("Non sono riuscito a usare l'invito, e rispondo ancora con la tua chiave · Usa l'invito", usa(INVITO))
        assertTrue(domande.chiaveTua.value)
        assertNull("nessuno l'ha messo in coda", server.posto)
        server.rete = true
        riga().single().alTocco()
        assertEquals("Sei dentro", riga().single().testo)
        assertFalse(domande.chiaveTua.value)
        dentro()
    }

    @Test
    fun `la stessa notizia si legge una volta sola`() = conPosto {
        server.pieno = true
        apri()
        inLista()
        server.sospeso = true
        assertEquals(EsitoInvito.SOSPESO, posto.entra(listOf(INVITO), nellaRiga = true))
        assertEquals(SOSPESO, riga().single().testo)
        riga().single().alTocco()
        assertEquals("letta, non ricompare", emptyList<Any>(), riga())
    }

    @Test
    fun `un messaggio con l'invito scritto nella barra o condiviso diventa «Entra con questo invito»`() = conPosto {
        server.pieno = true
        server.buoni += INVITO
        apri()
        inLista()
        assertNull("una frase qualunque resta una frase", capisci("ciao come stai"))
        servizi.bozza.allega(Allegato.Testo("tieni, filo.red/i/ABCD-2345"))
        val entra = riga().single { it.testo == ENTRA }
        assertTrue(entra.nellaBarra)
        entra.alTocco()
        dentro()
        assertEquals("l'invito non resta nella domanda", emptyList<Any>(), servizi.bozza.contenuto.value.allegati)
        val scritta = capisci("abcd-2345")!!
        assertEquals("Sei già dentro", (scritta.azione.esegui(scritta.argomenti) as EsitoAzione.Fatta).frase)
    }

    @Test
    fun `dal 90 per cento le risposte sono più semplici, al 100 ci si ferma, e lunedì riparte da sola`() = conPosto {
        server.usato = 0.92
        apri()
        aspetta("la settimana letta") { posto.stato.value.let { it is StatoDelPosto.Dentro && it.leggera } }
        val poco = "Resta poco per questa settimana: risposte più semplici fino a lunedì"
        assertEquals(poco, riga().single().testo)
        riga().single().alTocco()
        assertEquals("una volta a settimana", emptyList<Any>(), riga())

        // Il servizio si rifiuta prima che la lettura dica cento.
        posto.finita()
        aspetta("che si fermi") { posto.stato.value is StatoDelPosto.Finito }
        assertEquals("Usato il 100% · riparte lunedì", settimana())
        assertEquals("Per questa settimana ho finito. Riparto lunedì", riga().single().testo)
        ricontrolla()
        assertTrue("una lettura quasi piena non lo rimette in moto", posto.stato.value is StatoDelPosto.Finito)

        ora += 5 * UN_GIORNO
        server.usato = 0.0
        assertTrue("chi chiede lunedì riceve risposta, senza premere altro", posto.pronto().let { it is StatoDelPosto.Dentro && !it.leggera })
        // Oggi è lunedì: «lunedì» e basta sembrerebbe oggi.
        aspetta("la settimana nuova") { ricontrolla(); settimana() == "Usato il 0% · riparte lunedì 28 dicembre" }
        assertEquals(emptyList<Any>(), riga())
    }

    @Test
    fun `una domanda troppo grande per ciò che resta non finisce la settimana`() = conPosto {
        server.usato = 0.7
        apri()
        dentro()
        assertFalse(posto.finita())
        assertTrue(posto.stato.value is StatoDelPosto.Dentro)
        assertEquals("Usato il 70% · riparte lunedì", settimana())
        server.usato = 1.0
        assertTrue(posto.finita())
    }

    @Test
    fun `quando l'owner frena tutti, chi ha usato poco non legge che gli resta poco`() = conPosto {
        server.usato = 0.1
        server.freno = ora + 8 * 3_600_000L
        apri()
        dentro()
        ora += 2 * 3_600_000L
        aspetta("che lo sappia") { ricontrolla(); posto.stato.value.let { it is StatoDelPosto.Dentro && it.leggera } }
        assertEquals("Risposte più semplici fino alle 18:00", riga().single().testo)
    }

    @Test
    fun `se l'owner alza il limite si riparte prima di lunedì`() = conPosto {
        server.usato = 1.0
        apri()
        aspetta("che si fermi") { posto.stato.value is StatoDelPosto.Finito }
        posto.finita()
        ora += 120_000
        server.usato = 0.5
        assertTrue(posto.pronto() is StatoDelPosto.Dentro)
        assertEquals("Usato il 50% · riparte lunedì", settimana())
    }

    @Test
    fun `con una chiave sua non si chiede niente a nessuno, e tolta quella il posto arriva da solo`() = conPostoAllaRovescia(conChiaveTua = true) { apri ->
        apri()
        aspetta("che sappia della chiave") { posto.stato.value == StatoDelPosto.NonServe }
        ricontrolla()
        assertEquals(StatoDelPosto.NonServe, posto.pronto())
        server.buoni += INVITO
        assertEquals("un invito non toglie la chiave da solo", EsitoInvito.C_E_UNA_CHIAVE, posto.entra(listOf(INVITO), nellaRiga = false))
        assertEquals("niente è uscito dal telefono", emptyList<String>(), server.uscito)
        assertEquals("né voci né notizie", 0 to 0, voci().size to riga().size)
        domande.senzaChiave()
        dentro()
        assertEquals(1, server.quante("walletRedeem"))
    }

    @Test
    fun `se al primo avvio non ci si collega Filo lo dice, e riprova da solo quando torna la rete`() = conPosto {
        server.rete = false
        apri()
        aspetta("che si accorga") { posto.stato.value is StatoDelPosto.Irraggiungibile }
        assertEquals("Non riesco a collegarmi", settimana())
        assertEquals("la riga lo tace: nessuno ha ancora chiesto niente", emptyList<Any>(), riga())
        server.rete = true
        aspetta("che ascolti la rete") { rete.subscriptionCount.value > 0 }
        rete.emit(Unit)
        dentro()
    }

    @Test
    fun `un posto andato ad altri per inattività si richiede da solo, e uno sospeso lo dice`() = conPosto {
        apri()
        aspetta("la settimana letta") { settimana() == "Usato il 40% · riparte lunedì" }
        ricontrolla()
        server.posto = null
        server.chiave = NUOVA
        ora += 20 * UN_GIORNO
        ricontrolla()
        assertEquals("un posto nuovo, senza dire niente", NUOVA, posto.chiave())
        assertEquals(emptyList<Any>(), riga())
        server.sospeso = true
        ora += UN_GIORNO
        ricontrolla()
        assertEquals(StatoDelPosto.Sospeso, posto.stato.value)
        assertEquals(SOSPESO, riga().single().testo)
        assertEquals("Il tuo accesso è sospeso", settimana())
    }

    @Test
    fun `una chiave rifiutata si cambia se il server ne ha un'altra`() = conPosto {
        apri()
        dentro()
        server.daRitirare = true
        server.chiave = NUOVA
        assertTrue(posto.rifiutata(CHIAVE))
        assertEquals(NUOVA, posto.chiave())
    }

    @Test
    fun `persa per strada la chiave nuova se ne chiede un'altra, al più una al giorno, e un server giù non si ricorda`() = conPosto {
        apri()
        dentro()
        server.chiave = NUOVA
        server.rete = false
        assertFalse("il server non risponde", posto.rifiutata(CHIAVE))
        server.rete = true
        assertTrue("appena torna, senza aspettare un minuto", posto.rifiutata(CHIAVE))
        assertEquals(NUOVA, posto.chiave())
        ora += 120_000
        assertFalse(posto.rifiutata(NUOVA))
        assertEquals("una sola al giorno", 1, server.quante("walletReissue"))
    }

    @Test
    fun `persa la chiave, un «fra poco» del server costa un quarto d'ora e non un giorno`() = conPosto {
        server.posto = "si"
        server.noAllaNuova = "too_soon"
        apri()
        aspetta("la chiave richiesta") { server.quante("walletReissue") == 1 }
        server.noAllaNuova = null
        ora += 16 * 60_000
        ricontrolla()
        dentro()
        assertEquals(CHIAVE, posto.chiave())
    }

    @Test
    fun `chi risponde e non doveva viene segnalato all'owner, e la segnalazione non porta altro`() = conPosto {
        server.config = """{"fields":{"excludedProviders":{"arrayValue":{"values":[{"stringValue":"Escluso Inventato"}]}}}}"""
        apri()
        dentro()
        aspetta("le regole dell'owner") { posto.regia.value.esclusi == listOf("Escluso Inventato") }
        assertTrue(posto.haServito("Anthropic", OPUS))
        assertTrue("non si sa chi è stato: non si accusa nessuno", posto.haServito(null, OPUS))
        assertFalse(posto.haServito("Escluso Inventato/eu", OPUS))
        ricontrolla()
        aspetta("la segnalazione") { server.documenti.isNotEmpty() }
        val violata = server.documenti.single().second.getJSONObject("politica_violata").getJSONObject("mapValue").getJSONObject("fields")
        assertEquals(listOf("filo-chat|$OPUS|Escluso Inventatoeu|excluded|personal"), violata.keys().asSequence().toList())
        ricontrolla()
        assertEquals("una volta sola", 1, server.documenti.size)
        assertFalse("un altro che non è Anthropic", posto.haServito("Amazon Bedrock", OPUS))
    }

    @Test
    fun `la chiave del posto non sta in chiaro, né in un registro, né in ciò che si salva o si manda`() = conPosto {
        apri()
        dentro()
        aspetta("la settimana letta") { settimana() == "Usato il 40% · riparte lunedì" }
        posto.haServito("Escluso Inventato", OPUS)
        server.rete = false
        ora += UN_GIORNO
        ricontrolla()
        server.rete = true
        ricontrolla()
        aspetta("la segnalazione") { server.documenti.isNotEmpty() }
        for (impostazione in Ingresso.impostazioni) {
            assertTrue("${impostazione.chiave} finirebbe nel file dei dati", impostazione.segreta)
            assertFalse(impostazione.chiave, CHIAVE in servizi.impostazioni.leggi(impostazione).toString())
        }
        assertNotNull(posto.chiave())
        val visto = server.uscito + ShadowLog.getLogs().map { "${it.msg} ${it.throwable}" } + voci().toString() + riga().map { it.testo + it.perche } + posto.stato.value.toString() + servizi.filo.flusso(100).first().toString()
        assertFalse(visto.any { CHIAVE in it })
    }
}
