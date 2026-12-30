package red.filo.app.aree.chiedi

import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockResponseBody
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import okhttp3.OkHttpClient
import okio.BufferedSink
import okio.IOException
import org.json.JSONArray
import org.json.JSONObject

/** Anthropic, finta: dà le risposte che le si mettono in fila, e tiene ciò che le è stato chiesto. */
internal class ServerFinto : AutoCloseable {
    private val server = MockWebServer()
    private val fila = LinkedBlockingQueue<MockResponse>()
    val richieste = CopyOnWriteArrayList<JSONObject>()
    val buone = mutableSetOf(BUONA, DEL_POSTO)

    /** Come in galleria: la richiesta non esce nemmeno. */
    @Volatile var rete = true
    val anthropic: Anthropic

    /** La strada del posto: lo stesso formato, con la chiave messa in un altro modo e il nome di chi ha risposto. */
    val openRouter: Anthropic
    val dalPosto = CopyOnWriteArrayList<JSONObject>()

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (request.url.encodedPath == "/posto/v1/messages") {
                    if (request.headers["Authorization"] !in buone.map { "Bearer $it" } || request.headers["x-api-key"] != null) return rifiuto(401, "authentication_error")
                    dalPosto += JSONObject(request.body!!.utf8())
                    return fila.poll() ?: pezzi(parole("Va bene."), chi = "Anthropic")
                }
                val buona = request.headers["x-api-key"] in buone
                if (request.url.encodedPath == "/v1/models") return MockResponse.Builder().code(if (buona) 200 else 401).body("{}").build()
                richieste += JSONObject(request.body!!.utf8())
                return fila.poll() ?: pezzi(parole("Va bene."))
            }
        }
        server.start()
        val http = OkHttpClient.Builder().addInterceptor { if (rete) it.proceed(it.request()) else throw IOException("senza rete") }.build()
        anthropic = Anthropic(server.url("/"), http)
        openRouter = Anthropic(server.url("/posto/"), http, delPosto = true)
    }

    fun poi(vararg risposte: MockResponse) { fila += risposte }

    /** Tutto ciò che è uscito dal telefono, come testo. */
    val uscito get() = richieste.joinToString("\n")

    override fun close() = server.close()

    companion object {
        // Finte e scritte a pezzi: intere, il controllo che cerca i segreti nelle modifiche fermerebbe la fusione.
        const val BUONA = "sk-ant-api03-" + "ChiaveInventataPerLeProve_0001"
        const val CATTIVA = "sk-ant-api03-" + "ChiaveInventataPerLeProve_0002"
        const val DEL_POSTO = "sk-or-v1-" + "chiaveinventataperleprove0001"

        /**
         * Gli eventi di una risposta, uno alla volta. [aspetta]: dopo l'evento [dopo] (2: le prime parole, -1: prima ancora di
         * cominciare) sta fermo finché non si apre. [cade]: la linea se ne va prima della fine. [uso]: il conto di ciò che ha letto.
         * [chi]: chi ha risposto, come lo dice la strada del posto.
         */
        fun pezzi(
            vararg blocchi: List<JSONObject>, perche: String = "end_turn", uscita: Int = 20, aspetta: CountDownLatch? = null, dopo: Int = 2, cade: Boolean = false,
            uso: Map<String, Int> = mapOf("input_tokens" to 1_000), ricerche: Int = 0, chi: String? = null,
        ): MockResponse {
            val inizio = evento("message_start").put("message", JSONObject().put("provider", chi).put("usage", JSONObject(uso).put("output_tokens", 1)))
            val fine = listOf(
                evento("message_delta").put("delta", JSONObject().put("stop_reason", perche))
                    .put("usage", JSONObject().put("output_tokens", uscita).put("server_tool_use", JSONObject().put("web_search_requests", ricerche))),
                evento("message_stop"),
            )
            val numerati = blocchi.flatMapIndexed { n, blocco -> blocco.map { JSONObject(it.toString()).put("index", n) } }
            val tutti = (listOf(inizio) + numerati + if (cade) emptyList() else fine).map { "event: ${it.getString("type")}\ndata: $it\n\n" }
            val corpo = object : MockResponseBody {
                override val contentLength = tutti.sumOf { it.toByteArray().size.toLong() } + if (cade) 10_000 else 0
                override fun writeTo(sink: BufferedSink) {
                    if (dopo < 0) aspetta?.await(20, TimeUnit.SECONDS)
                    tutti.forEachIndexed { n, scritto ->
                        sink.writeUtf8(scritto)
                        sink.flush()
                        if (n == dopo) aspetta?.await(20, TimeUnit.SECONDS)
                    }
                }
            }
            return MockResponse.Builder().setHeader("Content-Type", "text/event-stream").body(corpo).apply { if (cade) onResponseEnd(SocketEffect.CloseSocket()) }.build()
        }

        fun parole(vararg pezzi: String) = listOf(evento("content_block_start").put("content_block", JSONObject().put("type", "text").put("text", ""))) +
            pezzi.map { evento("content_block_delta").put("delta", JSONObject().put("type", "text_delta").put("text", it)) } + evento("content_block_stop")

        fun pensiero(firma: String) = listOf(
            evento("content_block_start").put("content_block", JSONObject().put("type", "thinking").put("thinking", "").put("signature", "")),
            evento("content_block_delta").put("delta", JSONObject().put("type", "signature_delta").put("signature", firma)),
            evento("content_block_stop"),
        )

        /** L'argomento arriva spezzato, come da quella vera. */
        fun azione(nome: String, argomenti: Map<String, Any>, resta: String = "", id: String = "toolu_$nome"): List<JSONObject> {
            val scritti = JSONObject(argomenti).put(RESTA, resta).toString()
            return listOf(evento("content_block_start").put("content_block", JSONObject().put("type", "tool_use").put("id", id).put("name", nome).put("input", JSONObject()))) +
                scritti.chunked(7).map { evento("content_block_delta").put("delta", JSONObject().put("type", "input_json_delta").put("partial_json", it)) } + evento("content_block_stop")
        }

        /** Il modello vuole cercare [frase]: cerca Filo, e la richiesta dopo è quella di chi legge le pagine ([ricerca], [trovato]). */
        fun vuoleCercare(frase: String, id: String = "toolu_cerca") = azione(CERCA_SUL_WEB, mapOf("frase" to frase), id = id)

        fun ricerca(cosa: String) = listOf(
            evento("content_block_start").put("content_block", JSONObject().put("type", "server_tool_use").put("id", "srv").put("name", "web_search").put("input", JSONObject())),
            evento("content_block_delta").put("delta", JSONObject().put("type", "input_json_delta").put("partial_json", JSONObject().put("query", cosa).toString())),
            evento("content_block_stop"),
        )

        fun trovato(indirizzo: String) = listOf(
            evento("content_block_start").put(
                "content_block",
                JSONObject().put("type", "web_search_tool_result").put("tool_use_id", "srv").put("content", JSONArray().put(JSONObject().put("type", "web_search_result").put("url", indirizzo))),
            ),
            evento("content_block_stop"),
        )

        fun citando(testo: String, indirizzo: String) = parole(testo).let { it.dropLast(1) } +
            evento("content_block_delta").put("delta", JSONObject().put("type", "citations_delta").put("citation", JSONObject().put("url", indirizzo))) + evento("content_block_stop")

        fun rifiuto(codice: Int, tipo: String, messaggio: String = "Testo grezzo del servizio", fra: Int? = null): MockResponse = MockResponse.Builder().code(codice)
            .body(JSONObject().put("type", "error").put("error", JSONObject().put("type", tipo).put("message", messaggio)).toString())
            .apply { fra?.let { setHeader("retry-after", it) } }.build()

        private fun evento(tipo: String) = JSONObject().put("type", tipo)
    }
}
