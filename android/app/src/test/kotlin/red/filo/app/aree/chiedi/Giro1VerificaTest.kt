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

/**
 * Si corre copiandola come `Giro1VerificaTest.kt` fra le prove dell'area «chiedi», poi
 * `npm run android:test -- --tests "*Giro1VerificaTest"`.
 */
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

    /** L'orologio va avanti da solo: due cose fatte una dopo l'altra non hanno la stessa ora. */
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
            coroutineScope {
                val entra = async { posto.entra(listOf(INVITO), nellaRiga = true) }
                delay(200)
                libera.countDown()
                entra.await()
            }
            assertTrue("l'invito è arrivato a chi dà i posti", server.chiamate.any { it.second.optString("code") == INVITO })
            aspetta("il posto") { posto.stato.value is StatoDelPosto.Dentro }
        }
    }

    /** Chi usa una chiave sua apre il link e sceglie «Usa l'invito»: senza rallentare niente, si perde una volta su qualche volta. */
    @Test
    fun `r1 chi passa dalla chiave propria al posto con un invito buono entra ogni volta`() {
        val esiti = (1..30).map {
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
            }
            dentro
        }
        assertTrue("$esiti", esiti.all { it })
    }

    @Test
    fun `r2 su una rete lenta, quando l'invito è valso Filo non dice che non si collega`() = conRete({ giro ->
        if (giro.request().url.pathSegments.last() in setOf("accounts:signUp", "walletRedeem")) Thread.sleep(11_000)
        giro.proceed(giro.request())
    }) {
        server.pieno = true
        server.buoni += INVITO
        posto.entra(listOf(INVITO), nellaRiga = true)
        area.avvia(servizi)
        aspetta("il posto") { posto.stato.value is StatoDelPosto.Dentro }
        delay(500)
        assertFalse(riga().toString(), riga().any { "Non riesco a collegarmi" in it })
    }

    @Test
    fun `r3 il codice scritto in minuscolo nella barra è un invito`() = conPosto {
        for (modo in listOf("abcd-2345", "Abcd-2345", "abcd2345")) assertNotNull(modo, capisci(modo))
    }

    @Test
    fun `r4 un invito che non vale non lascia senza la chiave propria`() = conPosto(conChiaveTua = true) {
        server.pieno = true
        server.esauriti += INVITO
        apri()
        posto.entra(listOf(INVITO), nellaRiga = true)
        riga().first().alTocco()
        aspetta("la fine") { posto.stato.value !is StatoDelPosto.InArrivo }
        assertTrue("la chiave propria c'è ancora", domande.chiaveTua.value)
    }

    @Test
    fun `r5 di una domanda che non sta in ciò che resta non si dice «Adesso posso risponderti»`() = conBanco {
        ServerDeiPosti().use { posti ->
            posti.usato = 0.7
            this@Giro1VerificaTest.ora = ora
            servizi.impostazioni.azzera(CHIAVE)
            inPiu = listOf(ingresso(posti) { it.proceed(it.request()) })
            spegni()
            accendi()
            aspetta("il posto") { servizi.aree.accesso?.stato?.value is StatoDelPosto.Dentro }
            server.poi(rifiuto(402, "billing_error", "This request requires more credits, or fewer max_tokens. You requested up to 32000 tokens, but can only afford 12."))
            chiediEAspetta("riassumi questo lungo documento")
            delay(1_000)
            val letto = sotto()?.testo.orEmpty()
            assertFalse(letto, letto.startsWith("Adesso posso risponderti"))
        }
    }

    @Test
    fun `r6 col freno dell'owner non si dice che resta poco a chi ha usato poco`() = conRete({ giro ->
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
        assertFalse(riga().toString(), riga().any { "Resta poco" in it })
    }
}
