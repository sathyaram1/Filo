package red.filo.app.aree.chiedi

import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.ingresso.AreaIngresso
import red.filo.app.aree.ingresso.Attrezzi as AttrezziDelPosto
import red.filo.app.aree.ingresso.Posto
import red.filo.app.aree.ingresso.ServerDeiPosti
import red.filo.app.aree.ingresso.ServerDeiPosti.Companion.INVITO
import red.filo.app.aree.ingresso.conPosto
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.ServiziFinti

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1VerificaTest {
    private val cifra = object : Cifra {
        override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
        override fun apri(chiuso: String) = chiuso.removePrefix("chiusa:").reversed()
    }
    private val telefono = object : Telefono {
        override suspend fun copiato(): String? = null
        override fun apriPagina(indirizzo: String) = Unit
        override fun cercaSulWeb(parole: String) = Unit
        override suspend fun dici(testo: String) = Unit
    }

    @Volatile private var ora = LocalDateTime.of(2026, 12, 16, 10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

    private fun ingresso(server: ServerDeiPosti, inMezzo: Interceptor) = AreaIngresso {
        AttrezziDelPosto(
            server.indirizzi, server.http.newBuilder().addInterceptor(inMezzo).build(), "1.2.3", cifra, MutableSharedFlow(), MutableStateFlow(true), telefono,
            avvisa = {}, sottofondo = {}, adesso = { ora++ },
        )
    }

    private class Telefonino(val area: AreaIngresso, val servizi: ServiziFinti, val server: ServerDeiPosti) {
        val posto = servizi.aree.accesso as Posto
        suspend fun riga() = area.proposte(servizi).single().proposte.first().map { it.testo }
        suspend fun aspetta(cosa: String, vero: suspend () -> Boolean) {
            withTimeoutOrNull(60_000) { while (!vero()) { shadowOf(Looper.getMainLooper()).idle(); delay(10) } } ?: fail("Aspettavo: $cosa. Stato ${posto.stato.value}, riga ${riga()}, chiamate ${server.chiamate}")
        }
    }

    private fun conRete(inMezzo: Interceptor, prova: suspend Telefonino.() -> Unit) = ServerDeiPosti().use { server ->
        val area = ingresso(server, inMezzo)
        val servizi = ServiziFinti(ApplicationProvider.getApplicationContext(), listOf(area, object : Area {
            override val nome = "chiedi"
            private val sue = DomandeFinte()
            override fun domande(servizi: Servizi) = sue
        }))
        try { runBlocking { Telefonino(area, servizi, server).prova() } } finally { servizi.chiudi() }
    }

    /** Filo non è mai stato aperto: lo apre il link, mentre sta già chiedendo il posto da solo. */
    @Test
    fun `r1 l'invito che apre Filo la prima volta vale anche se il posto era già stato chiesto`() {
        val arrivato = CountDownLatch(1)
        val libera = CountDownLatch(1)
        conRete({ giro ->
            if (giro.request().url.pathSegments.last() == "walletRedeem" && arrivato.count > 0) { arrivato.countDown(); libera.await(10, TimeUnit.SECONDS) }
            giro.proceed(giro.request())
        }) {
            server.pieno = true
            server.buoni += INVITO
            area.avvia(servizi)
            aspetta("la prima richiesta") { arrivato.count == 0L }
            val esito = coroutineScope {
                val entra = async { posto.entra(listOf(INVITO), nellaRiga = true) }
                delay(200)
                libera.countDown()
                entra.await()
            }
            println("R1 esito=$esito stato=${posto.stato.value} riga=${riga()} chiamate=${server.chiamate}")
            assertTrue("l'invito è arrivato al server", server.chiamate.any { it.second.optString("code") == INVITO })
            assertTrue(posto.stato.value is StatoDelPosto.Dentro)
        }
    }

    @Test
    fun `r2 su una rete lenta, quando l'invito è valso Filo non dice che non si collega`() = conRete({ giro ->
        if (giro.request().url.pathSegments.last() in setOf("accounts:signUp", "walletRedeem")) Thread.sleep(11_000)
        giro.proceed(giro.request())
    }) {
        server.pieno = true
        server.buoni += INVITO
        val esito = coroutineScope { val e = async { posto.entra(listOf(INVITO), nellaRiga = true) }; e.await() }
        area.avvia(servizi)
        aspetta("il posto") { posto.stato.value is StatoDelPosto.Dentro }
        delay(500)
        println("R2 esito=$esito stato=${posto.stato.value} riga=${riga()}")
        assertFalse(riga().toString(), riga().any { "Non riesco a collegarmi" in it })
    }

    @Test
    fun `r3 il codice scritto come viene sulla tastiera`() = conPosto {
        server.pieno = true
        apri()
        aspetta("la lista") { posto.stato.value is StatoDelPosto.InLista }
        for (modo in listOf("ABCD-2345", "ABCD2345", "ABCD 2345", "abcd-2345", "Abcd-2345", "abcd2345", "il codice è ABCD-2345", "codice abcd-2345", "invito abcd-2345", "invito: ABCD2345", "ecco l'invito ABCD 2345"))
            println("R3 «$modo» -> ${capisci(modo) != null}")
        assertNotNull(capisci("abcd-2345"))
    }

    @Test
    fun `r4 un invito che non vale non lascia senza la chiave propria`() = conPosto(conChiaveTua = true) {
        server.pieno = true
        server.esauriti += INVITO
        apri()
        posto.entra(listOf(INVITO), nellaRiga = true)
        println("R4 prima ${riga().map { it.testo }}")
        riga().first().alTocco()
        aspetta("la fine") { posto.stato.value !is StatoDelPosto.InArrivo }
        println("R4 dopo stato=${posto.stato.value} chiaveTua=${domande.chiaveTua.value} riga=${riga().map { it.testo }} voci=${voci()}")
        assertTrue("la chiave propria c'è ancora", domande.chiaveTua.value)
    }

    /** Chi usa una chiave sua apre il link dell'owner e sceglie «Usa l'invito». */
    @Test
    fun `r1 chi passa dalla chiave propria al posto con un invito buono entra`() {
        val esiti = (1..15).map {
            var dentro = false
            conPosto(conChiaveTua = true) {
                server.pieno = true
                server.buoni += INVITO
                apri()
                aspetta("che ci sia la chiave") { posto.stato.value is StatoDelPosto.NonServe }
                posto.entra(listOf(INVITO), nellaRiga = true)
                riga().first().alTocco()
                delay(300)
                dentro = posto.stato.value is StatoDelPosto.Dentro
                println("R1b $dentro ${posto.stato.value} ${riga().map { it.testo }} ${server.chiamate.map { it.first + it.second.optString("code") }}")
            }
            dentro
        }
        assertTrue("$esiti", esiti.all { it })
    }

    @Test
    fun `r5una domanda che non ci sta dice che è lei, e non promette di rispondere adesso`() = conBanco {
        ServerDeiPosti().use { posti ->
            posti.usato = 0.7
            this@Giro1VerificaTest.ora = ora
            val area = ingresso(posti) { it.proceed(it.request()) }
            servizi.impostazioni.azzera(CHIAVE)
            inPiu = listOf(area)
            spegni()
            accendi()
            aspetta("il posto") { servizi.aree.accesso?.stato?.value is StatoDelPosto.Dentro }
            repeat(3) { server.poi(rifiuto(402, "billing_error", "This request requires more credits, or fewer max_tokens. You requested up to 32000 tokens, but can only afford 12.")) }
            chiediEAspetta("riassumi questo lungo documento")
            for (n in 1..6) {
                println("R5 $n stato=${servizi.aree.accesso?.stato?.value} sotto=${sotto()?.testo} azioni=${sotto()?.risposte?.map { it.testo }} alTocco=${sotto()?.alTocco != null} proposte=${proposte().map { it.testo }}")
                delay(400)
                this@Giro1VerificaTest.ora += 5_000
            }
            println("R5 mandate ${server.dalPosto.size}")
            val primo = sotto()?.testo
            if (sotto()!!.risposte.any { it.testo == "Chiedi adesso" }) tocca("Chiedi adesso")
            delay(1_000)
            println("R5 dopo il tocco stato=${servizi.aree.accesso?.stato?.value} sotto=${sotto()?.testo} mandate=${server.dalPosto.size}")
            assertFalse("$primo", primo.orEmpty().startsWith("Adesso posso risponderti"))
        }
    }

    private fun insieme(come: ServerDeiPosti.() -> Unit, prova: suspend Banco.(ServerDeiPosti, () -> StatoDelPosto?, suspend (String) -> Unit) -> Unit) = conBanco {
        ServerDeiPosti().use { posti ->
            posti.come()
            this@Giro1VerificaTest.ora = ora
            servizi.impostazioni.azzera(CHIAVE)
            inPiu = listOf(ingresso(posti) { it.proceed(it.request()) })
            spegni()
            accendi()
            prova(posti, { servizi.aree.accesso?.stato?.value }) { quando ->
                val riga = servizi.aree.proposte.flatMap { it.proposte.first() }.map { it.testo }
                println("E $quando stato=${servizi.aree.accesso?.stato?.value} risposta=${risposta()} sotto=${sotto()?.testo?.replace("\n", " / ")} azioni=${sotto()?.risposte?.map { it.testo }} proposte=$riga mandate=${server.dalPosto.size}")
            }
        }
    }

    @Test
    fun `e1 marta scrive prima che il posto arrivi`() = insieme({}) { _, _, dici ->
        chiedi("scrivi a Bianchi")
        dici("subito")
        aspetta("la risposta") { risposta() != null }
        dici("dopo")
    }

    @Test
    fun `e2 marta senza rete al primo avvio`() = insieme({ rete = false }) { posti, _, dici ->
        chiediEAspetta("scrivi a Bianchi")
        dici("senza rete")
        posti.rete = true
        tocca("Riprova")
        delay(500)
        dici("dopo Riprova")
    }

    @Test
    fun `e3 aldo in lista, poi tocca a lui`() = insieme({ pieno = true }) { posti, _, dici ->
        chiediEAspetta("a che ora passa l'autobus")
        dici("in lista")
        chiediEAspetta("e quello di ritorno")
        dici("seconda domanda")
        posti.toccaALui()
        this@Giro1VerificaTest.ora += 3_600_000
        (servizi.aree.accesso as Posto).ricontrolla()
        delay(500)
        dici("tocca a lui")
        val riga = servizi.aree.proposte.flatMap { it.proposte.first() }.first { it.testo.startsWith("Adesso") }
        riga.alTocco()
        println("E dove ${servizi.navigazione.pila.value.last()}")
        dici("riga toccata")
        tocca("Chiedi adesso")
        dici("chiesta")
        println("E tutti ${domande.stati.first().mapValues { it.value.testo }}")
    }

    @Test
    fun `e4 noor finisce la settimana e torna lunedì`() = insieme({ usato = 0.95 }) { posti, _, dici ->
        aspetta("la lettura") { servizi.aree.accesso?.stato?.value.let { it is StatoDelPosto.Dentro && it.leggera } }
        dici("leggera")
        chiediEAspetta("riassumi il primo")
        println("E modello ${server.dalPosto.last().getString("model")}")
        posti.usato = 1.0
        server.poi(rifiuto(402, "billing_error", "Key limit exceeded (weekly limit)."))
        chiediEAspetta("riassumi il secondo")
        delay(500)
        dici("finita")
        posti.usato = 0.0
        ora += 6 * 24 * 3_600_000L
        this@Giro1VerificaTest.ora = ora
        (servizi.aree.accesso as Posto).ricontrolla()
        delay(500)
        dici("lunedì")
        tocca("Chiedi adesso")
        delay(300)
        dici("richiesta")
    }

    @Test
    fun `r6col freno dell'owner non si dice che resta poco a chi ha usato poco`() = conRete({ giro ->
        if (giro.request().url.pathSegments.last() != "walletState") giro.proceed(giro.request())
        else Response.Builder().request(giro.request()).protocol(Protocol.HTTP_1_1).code(200).message("ok").body(
            JSONObject().put("result", JSONObject().put("configured", true).put("posto", "si").put("sogliaLeggera", 90).put("frenoComune", JSONObject().put("acceso", true).put("fino", ora + 6 * 3_600_000L)))
                .toString().toResponseBody("application/json".toMediaType()),
        ).build()
    }) {
        server.usato = 0.1
        area.avvia(servizi)
        aspetta("il posto") { posto.stato.value is StatoDelPosto.Dentro }
        aspetta("la lettura") { posto.ricordo.value.usato != null }
        delay(500)
        ora += 2 * 3_600_000L
        posto.ricontrolla()
        println("R6 stato=${posto.stato.value} riga=${riga()} voci=${area.vociDiPagina(servizi).map { it.testo to (it.valore.first() to it.sotto.first()) }}")
        assertFalse(riga().toString(), riga().any { "Resta poco" in it })
    }
}
