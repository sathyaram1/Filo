package red.filo.app.aree.chiedi

import android.util.Base64
import android.util.Base64OutputStream
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.EventListener
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import okio.BufferedSink
import okio.utf8Size
import org.json.JSONArray
import org.json.JSONObject

/**
 * Perché il servizio non ha risposto. Il suo testo e il numero dell'errore non escono da questo file. Le ultime quattro
 * riguardano il posto, di chi non ha una chiave sua: non ci si arriva, si è in lista, la settimana è finita, è sospeso.
 */
internal enum class Causa { RETE, CHIAVE, CREDITI, TETTO, OCCUPATO, MODELLO, LUNGA, ALTRO, COLLEGAMENTO, LISTA, LIMITE, SOSPESO }

/** Ciò che arriva da una chiamata, nell'ordine in cui arriva. Finisce sempre con [Fine] o [Guasto]. */
internal sealed interface Arrivo {
    /** Cosa è costato leggere la domanda: arriva prima delle parole. [chi]: chi sta rispondendo, se il servizio lo dice. */
    data class Letta(val uso: Uso, val chi: String? = null) : Arrivo

    /** Ha risposto [chi], che non doveva. La risposta va avanti: chi ha chiesto lo deve sapere. */
    data class Fuori(val chi: String) : Arrivo
    data class Testo(val testo: String) : Arrivo

    /** Ha fatto una ricerca sul web, che si paga. */
    data object Cerca : Arrivo
    data class Fonte(val indirizzo: String) : Arrivo

    /** [contenuto]: i blocchi interi e com'erano, da ridare se la conversazione continua con l'esito di un'azione. */
    data class Fine(val perche: String, val contenuto: JSONArray, val uso: Uso) : Arrivo

    /**
     * [fra]: quanto chiede di aspettare il servizio, in millisecondi. [spesa]: falso se di sicuro non è costata niente.
     * [bastano]: con [Causa.LIMITE], i token di risposta che ci starebbero ancora. [nota]: con [Causa.LUNGA], per cosa è troppo lunga.
     */
    data class Guasto(val causa: Causa, val fra: Long? = null, val spesa: Boolean = false, val bastano: Int? = null, val nota: String? = null) : Arrivo
}

internal enum class EsitoProva { BUONA, NON_BUONA, NON_SO }

/**
 * L'API dei messaggi di Anthropic. La chiave viaggia solo nella sua intestazione, e nessun errore la porta con sé.
 * [delPosto]: la stessa, servita da OpenRouter, che vuole la chiave in un altro modo e dice i rifiuti con altre parole.
 */
internal class Anthropic(private val indirizzo: HttpUrl = VERO, http: OkHttpClient = OkHttpClient(), private val delPosto: Boolean = false) {
    // Senza seguire i rimandi: la chiave non deve arrivare a un indirizzo che non è questo.
    private val http = http.newBuilder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(15, TimeUnit.SECONDS).readTimeout(90, TimeUnit.SECONDS).writeTimeout(60, TimeUnit.SECONDS)
        .eventListener(object : EventListener() {
            override fun requestBodyEnd(call: Call, byteCount: Long) { call.request().tag(Partita::class.java)?.tutta = true }
        }).build()
    private val aPezzi = EventSources.createFactory(this.http)

    private fun richiesta(chiave: String, vararg strada: String) = Request.Builder()
        .url(indirizzo.newBuilder().apply { strada.forEach(::addPathSegment) }.build())
        .header("anthropic-version", "2026-10-21")
        .apply { if (delPosto) header("Authorization", "Bearer $chiave").header("HTTP-Referer", "https://filo.local").header("X-Title", "Filo") else header("x-api-key", chiave) }

    fun chiedi(chiave: String, corpo: JSONObject): Flow<Arrivo> = callbackFlow {
        val partita = Partita()
        // Compressa, una risposta a pezzi può restare ferma in un cuscinetto lungo la strada.
        val richiesta = richiesta(chiave, "v1", "messages").header("Accept-Encoding", "identity").tag(Partita::class.java, partita)
            .post(Corpo(corpo)).build()
        val lettura = Lettura(delPosto) { trySend(it) }
        val arrivo = aPezzi.newEventSource(richiesta, object : EventSourceListener() {
            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                // Un pezzo che non si capisce non deve far cadere l'app: vale come un guasto del servizio.
                if (runCatching { lettura.evento(JSONObject(data)) }.isFailure) lettura.guasto(Arrivo.Guasto(Causa.ALTRO, spesa = true))
                if (lettura.finita) close()
            }

            override fun onClosed(eventSource: EventSource) {
                lettura.guasto(Arrivo.Guasto(Causa.RETE, spesa = true))
                close()
            }

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                lettura.guasto(if (response == null || response.isSuccessful) Arrivo.Guasto(Causa.RETE, spesa = partita.tutta) else guastoDi(response, delPosto))
                close()
            }
        })
        awaitClose { arrivo.cancel() }
    }.buffer(Channel.UNLIMITED)

    /** Una richiesta che non spende: l'elenco dei modelli. */
    suspend fun prova(chiave: String): EsitoProva = suspendCancellableCoroutine { attesa ->
        val chiamata = http.newCall(richiesta(chiave, "v1", "models").build())
        attesa.invokeOnCancellation { chiamata.cancel() }
        chiamata.enqueue(object : Callback {
            override fun onFailure(call: Call, e: java.io.IOException) { if (attesa.isActive) attesa.resume(EsitoProva.NON_SO) }
            override fun onResponse(call: Call, response: Response) = response.use {
                val esito = when {
                    it.isSuccessful -> EsitoProva.BUONA
                    it.code == 401 || it.code == 403 -> EsitoProva.NON_BUONA
                    else -> EsitoProva.NON_SO
                }
                if (attesa.isActive) attesa.resume(esito)
            }
        })
    }

    internal companion object {
        val VERO = "https://api.anthropic.com/".toHttpUrl()
        val OPENROUTER = "https://openrouter.ai/api/".toHttpUrl()
    }
}

/** Un file dentro una richiesta: sta al posto dei suoi byte, che si leggono solo mentre partono. */
internal class InBase64(val file: File) {
    private val segno = UUID.randomUUID().toString()
    override fun toString() = segno
}

/** Un PDF da novanta milioni di byte, tenuto tutto in memoria per comporre la richiesta, chiuderebbe l'app. */
private class Corpo(corpo: JSONObject) : RequestBody() {
    private val testo = corpo.toString()
    private val file = dentro(corpo).map { testo.indexOf(it.toString()) to it }.sortedBy { it.first }

    override fun contentType() = "application/json".toMediaType()
    override fun contentLength() = testo.utf8Size() + file.sumOf { (_, f) -> (f.file.length() + 2) / 3 * 4 - f.toString().length }

    override fun writeTo(sink: BufferedSink) {
        var fin = 0
        for ((posto, quello) in file) {
            sink.writeUtf8(testo, fin, posto)
            Base64OutputStream(sink.outputStream(), Base64.NO_WRAP or Base64.NO_CLOSE).use { a -> quello.file.inputStream().use { it.copyTo(a) } }
            fin = posto + quello.toString().length
        }
        sink.writeUtf8(testo, fin, testo.length)
    }

    private fun dentro(cosa: Any?): List<InBase64> = when (cosa) {
        is InBase64 -> listOf(cosa)
        is JSONObject -> cosa.keys().asSequence().toList().flatMap { dentro(cosa.opt(it)) }
        is JSONArray -> (0 until cosa.length()).flatMap { dentro(cosa.opt(it)) }
        else -> emptyList()
    }
}

/** Se la domanda è arrivata intera ad Anthropic: da lì in poi la paga anche chi perde la rete prima della risposta. */
private class Partita {
    @Volatile var tutta = false
}

/** Gli eventi di una risposta a pezzi, rimessi insieme in blocchi. Un tipo che non si conosce si salta. */
private class Lettura(private val delPosto: Boolean, private val manda: (Arrivo) -> Unit) {
    private val blocchi = sortedMapOf<Int, JSONObject>()
    private val pezzi = mutableMapOf<Int, StringBuilder>()
    private var uso = Uso()
    private var perche: String? = null
    var cominciata = false
        private set
    var finita = false
        private set

    fun guasto(guasto: Arrivo.Guasto) {
        if (finita) return
        finita = true
        manda(guasto)
    }

    fun evento(e: JSONObject) {
        if (finita) return
        when (e.optString("type")) {
            "message_start" -> {
                cominciata = true
                val messaggio = e.getJSONObject("message")
                uso = usoDi(messaggio.optJSONObject("usage"))
                manda(Arrivo.Letta(uso, messaggio.optString("provider").takeIf { it.isNotBlank() }))
            }
            "content_block_start" -> inizia(e.getInt("index"), e.getJSONObject("content_block"))
            "content_block_delta" -> cresce(e.getInt("index"), e.getJSONObject("delta"))
            "content_block_stop" -> chiudi(e.getInt("index"))
            "message_delta" -> {
                e.optJSONObject("delta")?.let { d -> if (!d.isNull("stop_reason")) perche = d.getString("stop_reason") }
                uso = usoDi(e.optJSONObject("usage"))
            }
            "message_stop" -> {
                finita = true
                manda(Arrivo.Fine(perche.orEmpty(), JSONArray(blocchi.values), uso))
            }
            "error" -> guasto(guastoDi(0, e.optJSONObject("error"), delPosto).copy(spesa = cominciata))
        }
    }

    private fun inizia(quale: Int, blocco: JSONObject) {
        blocchi[quale] = blocco
        pezzi[quale] = StringBuilder()
        if (blocco.optString("type") == "text" && blocco.optString("text").isNotEmpty()) manda(Arrivo.Testo(blocco.getString("text")))    }

    private fun cresce(quale: Int, d: JSONObject) {
        val blocco = blocchi.getValue(quale)
        when (d.optString("type")) {
            "text_delta" -> {
                pezzi.getValue(quale).append(d.getString("text"))
                manda(Arrivo.Testo(d.getString("text")))
            }
            "input_json_delta" -> pezzi.getValue(quale).append(d.getString("partial_json"))
            "thinking_delta" -> pezzi.getValue(quale).append(d.getString("thinking"))
            "signature_delta" -> blocco.put("signature", blocco.optString("signature") + d.getString("signature"))
            "citations_delta" -> {
                val fonte = d.getJSONObject("citation")
                blocco.put("citations", (blocco.optJSONArray("citations") ?: JSONArray()).put(fonte))
                fonte.optString("url").takeIf { it.isNotEmpty() }?.let { manda(Arrivo.Fonte(it)) }
            }
        }
    }

    private fun chiudi(quale: Int) {
        val blocco = blocchi.getValue(quale)
        val arrivato = pezzi.getValue(quale).toString()
        when (blocco.optString("type")) {
            "text" -> blocco.put("text", blocco.optString("text") + arrivato)
            "thinking" -> blocco.put("thinking", blocco.optString("thinking") + arrivato)
            "tool_use", "server_tool_use" -> {
                if (arrivato.isNotEmpty()) blocco.put("input", JSONObject(arrivato))
                if (blocco.optString("name") == RICERCA_SUL_WEB) manda(Arrivo.Cerca)
            }
        }
    }

    /** Il conto dell'evento è già il totale fin lì; un campo che manca vale quello di prima. */
    private fun usoDi(u: JSONObject?): Uso = if (u == null) uso else Uso(
        nuovi = u.numero("input_tokens", uso.nuovi),
        scritti = u.numero("cache_creation_input_tokens", uso.scritti),
        letti = u.numero("cache_read_input_tokens", uso.letti),
        uscita = u.numero("output_tokens", uso.uscita),
        ricerche = u.optJSONObject("server_tool_use")?.numero("web_search_requests", uso.ricerche) ?: uso.ricerche,
    )

    private fun JSONObject.numero(nome: String, prima: Long) = if (isNull(nome)) prima else getLong(nome)
}

internal const val RICERCA_SUL_WEB = "web_search"

private fun guastoDi(risposta: Response, delPosto: Boolean): Arrivo.Guasto {
    val corpo = runCatching { JSONObject(risposta.peekBody(64_000).string()).optJSONObject("error") }.getOrNull()
    val fra = risposta.header("retry-after")?.trim()?.toDoubleOrNull()?.let { (it * 1000).toLong() }
    val guasto = guastoDi(risposta.code, corpo, delPosto)
    // Il servizio sa meglio di un elenco di codici se riprovare serve.
    val occupato = guasto.causa == Causa.ALTRO && risposta.header("x-should-retry") == "true"
    return guasto.copy(causa = if (occupato) Causa.OCCUPATO else guasto.causa, fra = fra)
}

private fun guastoDi(codice: Int, errore: JSONObject?, delPosto: Boolean): Arrivo.Guasto = if (delPosto) guastoDelPosto(codice, errore) else guastoDiAnthropic(codice, errore)

/** Le parole sono quelle che riconosce il PC (`src/main/services/providers/openrouter.js`): lì il limite di una chiave non ha un codice suo. */
private fun guastoDelPosto(codice: Int, errore: JSONObject?): Arrivo.Guasto {
    val testo = errore?.optString("message").orEmpty()
    // In mezzo a una risposta il numero non sta nell'intestazione, ma nell'errore.
    val numero = if (codice != 0) codice else errore?.optInt("code") ?: 0
    val tipo = errore?.optString("type").orEmpty()
    return when {
        numero == 402 || LIMITE_FINITO.containsMatchIn(testo) ->
            Arrivo.Guasto(Causa.LIMITE, bastano = CI_STANNO.find(testo)?.groupValues?.get(1)?.filter(Char::isDigit)?.toIntOrNull())
        numero == 401 || tipo == "authentication_error" -> Arrivo.Guasto(Causa.CHIAVE)
        numero == 403 -> Arrivo.Guasto(if (NON_VUOLE.containsMatchIn(testo)) Causa.ALTRO else Causa.CHIAVE)
        // Nessuno fra quelli ammessi può rispondere adesso. Il modello lo sceglie l'owner: chi chiede non ha niente da cambiare.
        numero == 404 -> Arrivo.Guasto(Causa.OCCUPATO)
        else -> guastoDiAnthropic(numero, errore)
    }
}

private val CI_STANNO = Regex("can only afford\\s+([\\d.,]+)", RegexOption.IGNORE_CASE)
private val LIMITE_FINITO = Regex("insufficient credits|key limit exceeded", RegexOption.IGNORE_CASE)
private val NON_VUOLE = Regex("moderat|flagged|guardrail|content policy", RegexOption.IGNORE_CASE)

private fun guastoDiAnthropic(codice: Int, errore: JSONObject?): Arrivo.Guasto {
    val tipo = errore?.optString("type").orEmpty()
    val dettaglio = errore?.optJSONObject("details")?.optString("error_code").orEmpty()
    val causa = when {
        codice == 402 || tipo == "billing_error" || dettaglio == "enforced_spend_limit_reached" -> Causa.CREDITI
        // I crediti finiti arrivano anche come una richiesta sbagliata qualunque: non c'è un codice, e li dice solo il testo.
        codice == 400 && CREDITI_FINITI.containsMatchIn(errore?.optString("message").orEmpty()) -> Causa.CREDITI
        codice == 401 || codice == 403 || tipo == "authentication_error" || tipo == "permission_error" -> Causa.CHIAVE
        codice == 404 || tipo == "not_found_error" -> Causa.MODELLO
        codice == 413 || tipo == "request_too_large" || (codice == 400 && TROPPO_LUNGA.containsMatchIn(errore?.optString("message").orEmpty())) -> Causa.LUNGA
        codice == 429 || codice >= 500 || tipo in setOf("rate_limit_error", "overloaded_error", "api_error", "timeout_error") -> Causa.OCCUPATO
        else -> Causa.ALTRO
    }
    return Arrivo.Guasto(causa)
}

private val CREDITI_FINITI = Regex("credit balance|usage limits", RegexOption.IGNORE_CASE)
private val TROPPO_LUNGA = Regex("prompt is too long|too many pdf pages|maximum of \\d+ pdf pages", RegexOption.IGNORE_CASE)
