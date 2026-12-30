package red.filo.app.aree.voce

import android.util.Base64
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okio.BufferedSink
import org.json.JSONArray
import org.json.JSONObject

/** Perché una frase non è diventata testo. Il nome resta scritto con gli audio in attesa: non si cambia. */
internal enum class Causa {
    RETE,

    /** Chi trascrive non ce la fa, o risponde una cosa che non si capisce. */
    NON_RISPONDE,
    CHIAVE,
    CREDITI,

    /** L'audio lo avrebbe avuto un servizio che Filo esclude: non è partito. */
    ESCLUSO,

    /** Non si sa a chi andrebbe: non è partito. */
    NON_SO_CHI,
}

internal enum class EsitoProva { BUONA, NON_BUONA, NON_SO }

internal sealed interface Risposta {
    /** [da]: chi ha servito, se lo dice già. [micro]: il costo in milionesimi di dollaro. */
    data class Testo(val testo: String, val id: String?, val da: String?, val micro: Long?) : Risposta
    data class Guasto(val causa: Causa) : Risposta
}

/** Chi ha servito davvero una trascrizione, chiesto dopo. */
internal data class Servita(val da: String?, val micro: Long?)

/** OpenRouter, per la sola voce. La chiave viaggia solo nella sua intestazione, e nessun errore la porta con sé. */
internal class OpenRouter(private val indirizzo: HttpUrl = VERO, http: OkHttpClient = OkHttpClient()) {
    // Senza seguire i rimandi: la chiave e l'audio non devono arrivare a un indirizzo che non è questo.
    private val http = http.newBuilder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(8, TimeUnit.SECONDS).writeTimeout(20, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()

    private fun richiesta(chiave: String?, strada: String, vararg cerca: Pair<String, String>) = Request.Builder()
        .url(indirizzo.newBuilder().addPathSegments("api/v1/$strada").apply { cerca.forEach { (k, v) -> addQueryParameter(k, v) } }.build())
        .apply { if (chiave != null) header("Authorization", "Bearer $chiave") }

    /** Una richiesta che non spende. */
    suspend fun prova(chiave: String): EsitoProva = manda(richiesta(chiave, "auth/key").build()) {
        when {
            it.isSuccessful -> EsitoProva.BUONA
            it.code == 401 || it.code == 403 -> EsitoProva.NON_BUONA
            else -> EsitoProva.NON_SO
        }
    } ?: EsitoProva.NON_SO

    /** I nomi di chi può servire il modello, ognuno in tutte le forme che ha. Lancia [IOException] senza rete; nullo se non si capisce. */
    suspend fun chiServe(modello: String): List<Host>? {
        val letto = manda(richiesta(null, "models/$modello/endpoints").build()) { r ->
            if (!r.isSuccessful) return@manda Letto(null)
            val tutti = JSONObject(r.body.string()).getJSONObject("data").getJSONArray("endpoints")
            Letto(List(tutti.length()) { tutti.getJSONObject(it) }.map { Host(it.testo("provider_name").orEmpty(), it.testo("tag").orEmpty()) })
        } ?: throw IOException("senza rete")
        return letto.host?.takeIf { tutti -> tutti.isNotEmpty() && tutti.none { it.nome.isBlank() } }
    }

    private class Letto(val host: List<Host>?)

    suspend fun trascrivi(chiave: String, modello: String, wav: ByteArray): Risposta {
        val corpo = JSONObject().put("model", modello).put("input_audio", JSONObject().put("data", QUI).put("format", "wav"))
            .put("provider", JSONObject().put("ignore", JSONArray(ESCLUSI))).toString()
        return manda(richiesta(chiave, "audio/transcriptions").post(Corpo(corpo.substringBefore(QUI), wav, corpo.substringAfter(QUI))).build()) { r ->
            if (!r.isSuccessful) {
                return@manda Risposta.Guasto(when (r.code) { 401, 403 -> Causa.CHIAVE; 402 -> Causa.CREDITI; else -> Causa.NON_RISPONDE })
            }
            val o = JSONObject(r.body.string())
            // Un errore può arrivare anche con un 200, e senza il testo non si sa se la frase era vuota.
            val testo = o.testo("text") ?: return@manda Risposta.Guasto(Causa.NON_RISPONDE)
            Risposta.Testo(testo, r.header("x-generation-id") ?: o.testo("id"), o.testo("provider"), o.optJSONObject("usage")?.micro("cost"))
        } ?: Risposta.Guasto(Causa.RETE)
    }

    /** Nullo se non lo sa ancora dire. */
    suspend fun chiHaServito(chiave: String, id: String): Servita? = manda(richiesta(chiave, "generation", "id" to id).build()) { r ->
        if (!r.isSuccessful) null else JSONObject(r.body.string()).optJSONObject("data")?.let { Servita(it.testo("provider_name"), it.micro("total_cost")) }
    }

    /** Nullo se la rete non va, o se la risposta non si capisce per [leggi] che dà nullo. */
    private suspend fun <T : Any> manda(richiesta: Request, leggi: (Response) -> T?): T? = suspendCancellableCoroutine { attesa ->
        val chiamata = http.newCall(richiesta)
        attesa.invokeOnCancellation { chiamata.cancel() }
        chiamata.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (attesa.isActive) attesa.resume(null) }
            override fun onResponse(call: Call, response: Response) {
                val letto = response.use { r ->
                    try {
                        leggi(r)
                    } catch (_: IOException) {
                        null
                    } catch (_: org.json.JSONException) {
                        // Una pagina di un Wi-Fi che chiede di entrare risponde 200, e non è il servizio.
                        null
                    }
                }
                if (attesa.isActive) attesa.resume(letto)
            }
        })
    }

    /** L'audio entra già in base64 e non passa da una stringa: cinque minuti sono tredici milioni di lettere. */
    private class Corpo(prima: String, audio: ByteArray, dopo: String) : RequestBody() {
        private val pezzi = listOf(prima.toByteArray(), Base64.encode(audio, Base64.NO_WRAP), dopo.toByteArray())
        override fun contentType() = "application/json".toMediaType()
        override fun contentLength() = pezzi.sumOf { it.size.toLong() }
        override fun writeTo(sink: BufferedSink) { pezzi.forEach(sink::write) }
    }

    /** [tag] è quello con cui lo chiama il router, e può dire più del [nome]. */
    data class Host(val nome: String, val tag: String) {
        val escluso get() = escluso(nome) || escluso(tag)
    }

    internal companion object {
        val VERO = "https://openrouter.ai/".toHttpUrl()
        private const val QUI = "QUI-LA-VOCE"

        private fun JSONObject.testo(nome: String) = if (isNull(nome)) null else optString(nome)
        private fun JSONObject.micro(nome: String) = if (isNull(nome)) null else optDouble(nome).takeIf { it >= 0 }?.let { Math.round(it * 1_000_000) }
    }
}
