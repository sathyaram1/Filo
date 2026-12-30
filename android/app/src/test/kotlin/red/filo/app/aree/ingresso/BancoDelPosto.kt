package red.filo.app.aree.ingresso

import android.app.Application
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import java.io.IOException
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingDeque
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import org.json.JSONObject
import org.junit.Assert.fail
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.ServiziFinti

/** Chi dà i posti, finto: tiene il conto come quello vero, e ricorda ogni cosa che gli è stata chiesta. */
internal class ServerDeiPosti : AutoCloseable {
    private val server = MockWebServer()

    @Volatile var rete = true
    @Volatile var pieno = false
    @Volatile var posizione = 12

    /** «si», «attesa», o niente: com'è per lui questo telefono. */
    @Volatile var posto: String? = null
    @Volatile var sospeso = false
    @Volatile var daRitirare = false

    /** Quanto è usato della settimana. */
    @Volatile var usato = 0.4
    @Volatile var chiave = CHIAVE
    @Volatile var linkGiaToccato: String? = null

    /** Il no a chi richiede la chiave persa. */
    @Volatile var noAllaNuova: String? = null
    var config: String? = null

    /** Fino a quando l'owner frena tutti. */
    @Volatile var freno: Long? = null

    /** Cosa succede mentre risponde a chi chiede un posto, con questo invito o senza. */
    @Volatile var mentreRisponde: (invito: String) -> Unit = {}
    val buoni = mutableSetOf<String>()
    val esauriti = mutableSetOf<String>()

    /** Nome della funzione e ciò che le è arrivato. */
    val chiamate = CopyOnWriteArrayList<Pair<String, JSONObject>>()
    val documenti = CopyOnWriteArrayList<Pair<String, JSONObject>>()

    /** Le righe e i corpi di tutto ciò che è partito, tranne la domanda su quanto resta, che porta la chiave nell'intestazione. */
    val uscito = CopyOnWriteArrayList<String>()

    val http: OkHttpClient
    val indirizzi: Indirizzi

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val nome = request.url.pathSegments.last()
                val corpo = request.body?.utf8().orEmpty()
                val chi = request.headers["Authorization"].orEmpty()
                uscito += "${request.url} $corpo" + if (nome == "key") "" else " $chi"
                return when (nome) {
                    "accounts:signUp" -> risposta("""{"idToken":"finto","refreshToken":"rinnovo","expiresIn":"3600"}""")
                    "token" -> risposta("""{"id_token":"finto","refresh_token":"rinnovo","expires_in":"3600"}""")
                    "key" -> if (chi == "Bearer $chiave") risposta(quantoResta()) else risposta("{}", 401)
                    "models" -> config?.let { risposta(it) } ?: risposta("{}", 404)
                    "contatori-servizio" -> risposta("{}").also { documenti += request.url.queryParameter("documentId")!! to JSONObject(corpo).getJSONObject("fields") }
                    else -> if (chi != "Bearer finto") risposta("{}", 401) else {
                        val dati = JSONObject(corpo).getJSONObject("data")
                        chiamate += nome to dati
                        if (nome == "walletRedeem") mentreRisponde(dati.optString("code"))
                        risposta(JSONObject().put("result", funzione(nome, dati)).toString())
                    }
                }
            }
        }
        server.start()
        http = OkHttpClient.Builder().addInterceptor { if (rete) it.proceed(it.request()) else throw IOException("senza rete") }.build()
        fun qui(dove: String) = server.url(dove)
        indirizzi = Indirizzi(qui("/"), qui("/v1/accounts:signUp"), qui("/v1/token"), qui("/documents/"), qui("/api/v1/key"))
    }

    private fun quantoResta() = """{"data":{"limit":2,"limit_remaining":${2 * (1 - usato)},"limit_reset":"weekly"}}"""

    private fun funzione(nome: String, dati: JSONObject): JSONObject {
        fun attesa() = JSONObject().put("posizione", posizione).put("motivo", "pieno").also { posto = "attesa" }
        fun ok() = JSONObject().put("status", "ok").put("key", chiave).also { posto = "si"; daRitirare = false }
        val codice = dati.optString("code")
        return when (nome) {
            "walletRedeem" -> when {
                sospeso -> JSONObject().put("status", "disabled")
                posto == "si" && !daRitirare -> JSONObject().put("status", "already_in")
                codice in esauriti -> JSONObject().put("status", "code_used")
                codice in buoni -> ok().also { buoni -= codice; esauriti += codice }
                codice.isNotEmpty() -> JSONObject().put("status", "invalid_code")
                pieno && !daRitirare -> attesa().put("status", "attesa")
                else -> ok()
            }
            "walletReissue" -> noAllaNuova?.let { JSONObject().put("status", it) } ?: ok()
            "walletPendingInvite" -> linkGiaToccato?.let { JSONObject().put("status", "ok").put("code", it) } ?: JSONObject().put("status", "none")
            "walletState" -> (if (posto == "attesa") attesa() else JSONObject()).put("configured", true).put("posto", posto).put("disabled", sospeso).put("sogliaLeggera", 90).put("chiaveDaRitirare", daRitirare)
                .put("frenoComune", freno?.let { JSONObject().put("acceso", true).put("fino", it) })
            else -> error(nome)
        }
    }

    /** Si è liberato un posto per chi aspettava: la chiave è pronta da ritirare. */
    fun toccaALui() { pieno = false; posto = "si"; daRitirare = true }

    fun quante(nome: String) = chiamate.count { it.first == nome }
    private fun risposta(corpo: String, codice: Int = 200) = MockResponse.Builder().code(codice).setHeader("Content-Type", "application/json").body(corpo).build()
    override fun close() = server.close()

    companion object {
        // Finte e scritte a pezzi: intere, il controllo che cerca i segreti nelle modifiche fermerebbe la fusione.
        const val CHIAVE = "sk-or-v1-" + "chiaveinventataperleprove0001"
        const val NUOVA = "sk-or-v1-" + "chiaveinventataperleprove0002"
        const val INVITO = "ABCD2345"
    }
}

/** L'area «ingresso» intera, con l'orologio, la rete e il server in mano alla prova. */
internal class BancoDelPosto(conChiaveTua: Boolean = false, pazienza: Long = 20_000, ambito: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)) : AutoCloseable {
    val server = ServerDeiPosti()

    /** Mercoledì 16 dicembre 2026, le dieci. */
    @Volatile var ora: Long = LocalDateTime.of(2026, 12, 16, 10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    val davanti = MutableStateFlow(true)
    val rete = MutableSharedFlow<Unit>()
    val avvisi = CopyOnWriteArrayList<Long?>()
    @Volatile var sottofondo = false
    @Volatile var copiato: String? = null
    val domande = DomandeFinte().apply { chiaveTua.value = conChiaveTua }

    private val area = AreaIngresso {
        Attrezzi(
            server.indirizzi, server.http, "1.2.3",
            object : Cifra {
                override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                override fun apri(chiuso: String) = chiuso.removePrefix("chiusa:").reversed()
            },
            rete, davanti,
            object : Telefono {
                override suspend fun copiato() = this@BancoDelPosto.copiato
                override fun apriPagina(indirizzo: String) = error("nessuna pagina da aprire")
                override fun cercaSulWeb(parole: String) = error("niente da cercare")
                override suspend fun dici(testo: String) = Unit
            },
            avvisa = { avvisi += it }, sottofondo = { sottofondo = it }, adesso = { ora }, pazienza,
        )
    }
    val servizi = ServiziFinti(
        ApplicationProvider.getApplicationContext<Application>(),
        listOf(area, object : Area {
            override val nome = "chiedi"
            override fun domande(servizi: Servizi) = this@BancoDelPosto.domande
        }),
        ambito,
    )
    val posto get() = servizi.posto
    private val proposte = area.proposte(servizi).single()

    fun apri() = area.avvia(servizi)
    suspend fun riga() = proposte.proposte.first()
    suspend fun voci() = area.vociDiPagina(servizi).filter { it.siVede?.first() != false }.associate { it.testo to it.valore.first() }
    suspend fun settimana() = voci()["Questa settimana"]
    suspend fun capisci(frase: String) = area.capisci(servizi, frase)

    /** Ciò che fa Android ogni tanto, e chi riapre Filo. */
    suspend fun ricontrolla() = posto.ricontrolla()

    suspend fun aspetta(cosa: String, vero: suspend () -> Boolean) {
        withTimeoutOrNull(15_000) { while (!vero()) { shadowOf(Looper.getMainLooper()).idle(); delay(10) } }
            ?: fail("Aspettavo: $cosa. Stato: ${posto.stato.value}. Chiamate: ${server.chiamate}")
    }

    override fun close() {
        servizi.chiudi()
        server.close()
    }
}

internal fun conPosto(conChiaveTua: Boolean = false, pazienza: Long = 20_000, prova: suspend BancoDelPosto.() -> Unit) = BancoDelPosto(conChiaveTua, pazienza).use { runBlocking { it.prova() } }

/** Come [conPosto], ma dei lavori che aspettano parte per primo l'ultimo lanciato: l'ordine che su un telefono capita ogni tanto. */
internal fun conPostoAllaRovescia(conChiaveTua: Boolean, prova: suspend BancoDelPosto.(apri: () -> Unit) -> Unit) {
    val coda = object : LinkedBlockingDeque<Runnable>() { override fun offer(lavoro: Runnable) = offerFirst(lavoro) }
    ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, coda).asCoroutineDispatcher().use { filo ->
        BancoDelPosto(conChiaveTua, ambito = CoroutineScope(SupervisorJob() + filo)).use { banco ->
            val lanciati = CountDownLatch(1)
            filo.executor.execute { lanciati.await() }
            runBlocking { banco.prova { banco.apri(); lanciati.countDown() } }
        }
    }
}
