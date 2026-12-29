package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.ingresso.AreaIngresso
import red.filo.app.aree.ingresso.Attrezzi as AttrezziDelPosto
import red.filo.app.aree.ingresso.EsitoInvito
import red.filo.app.aree.ingresso.Posto
import red.filo.app.aree.ingresso.ServerDeiPosti
import red.filo.app.aree.ingresso.conPosto
import red.filo.app.comune.Cifra
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.StatoDelPosto

/** Esplorazione del giro 2: le due aree vere insieme. */
@RunWith(AndroidJUnit4::class)
class Giro2EsploraTest {
    private val fuori = StringBuilder()
    private fun dico(x: Any?) { println("G2| $x"); fuori.append(x).append('\n') }

    private class Tutto(val b: Banco, val posti: ServerDeiPosti, val area: AreaIngresso) {
        val posto get() = b.servizi.aree.accesso as Posto
        suspend fun riga() = area.proposte(b.servizi).single().proposte.first()
        suspend fun righe() = riga().map { it.testo }
        suspend fun voci() = area.vociDiPagina(b.servizi).filter { it.visibile?.first() != false }.map { it.testo to it.valore.first() } +
            b.domande.vociDiPagina().filter { it.visibile?.first() != false }.map { it.testo to it.valore.first() }
        suspend fun sotto() = b.sotto()?.let { "${it.testo} ${it.risposte.map { r -> r.testo }} tocco=${it.alTocco != null}" }
        suspend fun tuttiSotto() = b.domande.stati.first().toSortedMap().values.map { "${it.testo} ${it.risposte.map { r -> r.testo }}" }
    }

    private fun insieme(chiaveTua: Boolean = false, prima: ServerDeiPosti.() -> Unit = {}, prova: suspend Tutto.() -> Unit) = conBanco {
        val banco = this
        ServerDeiPosti().use { posti ->
            posti.prima()
            val area = AreaIngresso {
                AttrezziDelPosto(
                    posti.indirizzi, posti.http, "1.2.3",
                    object : Cifra {
                        override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                        override fun apri(chiuso: String) = chiuso.removePrefix("chiusa:").reversed()
                    },
                    rete, davanti,
                    object : Telefono {
                        override suspend fun copiato() = banco.copiato
                        override fun apriPagina(indirizzo: String) = Unit
                        override fun cercaSulWeb(parole: String) = Unit
                        override suspend fun dici(testo: String) = Unit
                    },
                    avvisa = { dico("AVVISO posto $it") }, sottofondo = {}, adesso = { ora }, pazienza = 3_000,
                )
            }
            if (!chiaveTua) servizi.impostazioni.azzera(CHIAVE)
            inPiu = listOf(area)
            spegni()
            accendi()
            Tutto(this, posti, area).prova()
        }
    }

    @Test
    fun `a 92 per cento una domanda grande, poi una piccola`() = insieme(prima = { usato = 0.92 }) {
        b.aspetta("dentro") { posto.stato.value.let { it is StatoDelPosto.Dentro && it.leggera } }
        b.server.poi(rifiuto(402, "billing_error", "This request requires more credits, or fewer max_tokens. You requested up to 32000 tokens, but can only afford 12."))
        b.chiediEAspetta("riassumi questo lungo documento")
        dico("grande: ${sotto()}  stato ${posto.stato.value} voci ${voci()} riga ${righe()}")
        b.ora += 30 * 60_000
        b.chiediEAspetta("che ore sono")
        dico("piccola dopo mezz'ora: risposta=${b.risposta()} sotto=${tuttiSotto()} stato ${posto.stato.value}")
        b.ora += 24 * 3_600_000L
        b.chiediEAspetta("e adesso?")
        dico("il giorno dopo: risposta=${b.risposta()} sotto=${tuttiSotto()} stato ${posto.stato.value} voci ${voci()}")
    }

    @Test
    fun `primo avvio irraggiungibile, poi al completo`() = insieme(prima = { rete = false; pieno = true }) {
        b.chiediEAspetta("a che ora passa l'autobus")
        dico("senza: ${sotto()} riga ${righe()} voci ${voci()}")
        posti.rete = true
        b.ora += 2 * 60_000
        posto.ricontrolla()
        b.aspetta("lista") { posto.stato.value is StatoDelPosto.InLista }
        delay(300)
        b.fermo()
        dico("in lista: ${sotto()} riga ${righe()}")
        b.domande.motore.lavora()
        dico("dopo il giro di fondo: ${sotto()} riga ${righe()}")
    }

    @Test
    fun `tre domande in lista, poi il posto`() = insieme(prima = { pieno = true }) {
        b.chiediEAspetta("uno")
        b.chiediEAspetta("due")
        b.chiediEAspetta("tre")
        dico("lista ${tuttiSotto()} ${righe()}")
        posti.toccaALui()
        posto.ricontrolla()
        b.aspetta("dentro") { posto.stato.value is StatoDelPosto.Dentro }
        repeat(6) {
            b.ora += 5_000
            val r = riga()
            dico("casa: ${r.map { p -> p.testo + " / " + p.chiave }}")
            r.firstOrNull()?.alTocco?.invoke()
            dico("  aperto ${b.servizi.navigazione.pila.value.lastOrNull()}")
            val primo = b.domande.stati.first().toSortedMap().values.firstOrNull()
            dico("  sotto ${primo?.testo}")
            primo?.risposte?.firstOrNull()?.alTocco?.invoke()
            delay(100); b.fermo()
        }
        dico("risposte ${b.cose()}")
    }

    @Test
    fun `un codice scritto nella barra`() = insieme(prima = { pieno = true; buoni += "ABCD2345" }) {
        b.aspetta("lista") { posto.stato.value is StatoDelPosto.InLista }
        for (frase in listOf("treno723", "bus 7234", "west-park", "wxyz-6789", "quanto mi resta", "Quanto mi rimane?", "quanto mi resta di questa settimana?", "quanto manca", "quando riparti?", "a quanto sono", "quanto posso ancora usarti?", "sono dentro?")) {
            dico("$frase -> ${area.capisci(b.servizi, frase)?.azione?.nome}")
        }
        b.chiediEAspetta("abcd-2345")
        dico("cose ${b.cose()} sotto ${tuttiSotto()} stato ${posto.stato.value} ${righe()}")
        b.chiediEAspetta("quanto mi resta?")
        dico("cose ${b.cose().takeLast(2)}")
    }

    @Test
    fun `la chiave propria, il posto, e avanti e indietro`() = insieme(chiaveTua = true, prima = { pieno = true }) {
        dico("con la sua: ${voci()} ${righe()}")
        b.server.poi(rifiuto(401, "authentication_error"))
        b.chiediEAspetta("uno")
        dico("rifiutata: ${sotto()} riga ${righe()} prop ${b.proposte().map { it.testo }}")
        b.tocca("Usa Filo senza chiave")
        dico("senza: ${sotto()} voci ${voci()} riga ${righe()}")
        posti.toccaALui()
        posto.ricontrolla()
        b.aspetta("dentro") { posto.stato.value is StatoDelPosto.Dentro }
        dico("arrivato: ${sotto()} voci ${voci()} riga ${righe()}")
        b.tocca("Chiedi adesso")
        dico("risposta ${b.risposta()} voci ${voci()} riga ${righe()}")
        b.domande.senzaChiave()
        b.domande.chiave.togli()
        delay(200)
        dico("tolta: ${voci()}")
    }

    @Test
    fun `chi ha la settimana finita incolla una chiave`() = insieme(prima = { usato = 1.0 }) {
        b.aspetta("finita") { posto.stato.value is StatoDelPosto.Finito }
        b.chiediEAspetta("uno")
        dico("finita: ${sotto()} voci ${voci()} riga ${righe()}")
        b.copiato = ServerFinto.BUONA
        b.domande.incollaChiave()
        b.aspetta("la sua") { b.domande.chiaveTua.first() }
        delay(300); b.fermo()
        dico("con la chiave: ${sotto()} voci ${voci()} riga ${righe()} risposta ${b.risposta()}")
        b.tocca("Chiedi adesso")
        dico("dopo: ${b.risposta()} sotto ${sotto()} riga ${righe()} ${b.server.richieste.size}/${b.server.dalPosto.size}")
        b.domande.chiave.togli()
        delay(300)
        dico("tolta: stato ${posto.stato.value} voci ${voci()} riga ${righe()}")
    }

    @Test
    fun `la domanda interrotta a metà e il lunedì`() = insieme(prima = { usato = 0.95 }) {
        b.aspetta("dentro") { posto.stato.value is StatoDelPosto.Dentro }
        b.server.poi(pezzi(parole("Prima parte della ri"), cade = true, chi = "Anthropic"), rifiuto(402, "billing_error", "Key limit exceeded"))
        posti.usato = 1.0
        b.chiediEAspetta("riassumi")
        dico("a metà: ${b.risposta()} sotto ${sotto()} riga ${righe()}")
        posti.usato = 0.0
        b.ora += 6 * 24 * 3_600_000L
        posto.ricontrolla()
        delay(200); b.fermo()
        dico("lunedì: ${b.risposta()} sotto ${sotto()} riga ${righe()} voci ${voci()}")
        b.tocca("Chiedi adesso")
        dico("ripresa: ${b.risposta()} sotto ${sotto()}")
    }

    @Test
    fun `inviti che arrivano in ogni momento`() {
        val conti = sortedMapOf<String, Int>()
        for (chiaveTua in listOf(false, true)) for (attesa in 0..40) conPosto(conChiaveTua = chiaveTua) {
            server.pieno = true
            server.buoni += "ABCD2345"
            server.mentreRisponde = { Thread.sleep(20) }
            apri()
            delay(attesa * 2L)
            val esito = coroutineScope { async { posto.entra(listOf("ABCD2345"), nellaRiga = true) }.await() }
            if (chiaveTua) riga().single().alTocco()
            aspetta("fermo") { posto.stato.value !is StatoDelPosto.InArrivo }
            delay(60)
            val come = "tua=$chiaveTua esito=${if (chiaveTua) "-" else esito} stato=${posto.stato.value::class.simpleName} riga=${riga().map { it.testo }} tua ora=${domande.chiaveTua.value}"
            conti[come] = (conti[come] ?: 0) + 1
        }
        conti.forEach { (k, v) -> dico("$v× $k") }
        check(EsitoInvito.entries.isNotEmpty())
        CopyOnWriteArrayList<Int>()
    }
}
