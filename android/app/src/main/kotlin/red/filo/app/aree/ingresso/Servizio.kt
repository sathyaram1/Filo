package red.filo.app.aree.ingresso

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.Call
import okhttp3.Callback
import okhttp3.FormBody
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject

/** Gli stessi posti a cui chiede il Filo per computer. */
internal class Indirizzi(
    val funzioni: HttpUrl = "https://europe-west1-filo-8b9cb.cloudfunctions.net/".toHttpUrl(),
    val identita: HttpUrl = "https://identitytoolkit.googleapis.com/v1/accounts:signUp".toHttpUrl(),
    val rinnovo: HttpUrl = "https://securetoken.googleapis.com/v1/token".toHttpUrl(),
    val archivio: HttpUrl = "https://firestore.googleapis.com/v1/projects/filo-8b9cb/databases/(default)/documents/".toHttpUrl(),
    val chiavi: HttpUrl = "https://openrouter.ai/api/v1/key".toHttpUrl(),
)

/** Dove si tiene l'identità anonima di questo telefono: senza, il server lo prenderebbe per un altro e gli darebbe un altro posto. */
internal interface Custodia {
    fun leggi(): String?
    fun scrivi(segreto: String)
}

/** Come si parla col server di Filo. Niente = non ci si è arrivati, o non si è capita la risposta. Nessun errore porta con sé una chiave. */
internal class Servizio(private val dove: Indirizzi, http: OkHttpClient, private val versione: String, private val custodia: Custodia, private val adesso: () -> Long) {
    // Senza seguire i rimandi: un'identità o una chiave non deve arrivare a un indirizzo che non è questo.
    private val http = http.newBuilder().followRedirects(false).followSslRedirects(false).callTimeout(15, TimeUnit.SECONDS).build()
    private val unoAllaVolta = Mutex()
    private var gettone: String? = null
    private var scade = 0L

    private class Risposta(val codice: Int, val corpo: JSONObject?)

    /** Una funzione del server, chiesta da questo telefono. */
    suspend fun chiama(nome: String, dati: JSONObject = JSONObject()): JSONObject? {
        val corpo = JSONObject().put("data", dati)
        return conIdentita { Request.Builder().url(dove.funzioni.newBuilder().addPathSegment(nome).build()).header("X-Filo-Versione", versione).post(corpo.inCorpo()) }
            ?.takeIf { it.codice == 200 }?.corpo?.optJSONObject("result")
    }

    /** Quanto resta della settimana di [chiave]. */
    suspend fun settimana(chiave: String): JSONObject? =
        manda(Request.Builder().url(dove.chiavi).header("Authorization", "Bearer $chiave").build())?.takeIf { it.codice == 200 }?.corpo?.let { it.optJSONObject("data") ?: it }

    /** Un documento che tutti possono leggere. */
    suspend fun documento(nome: String): JSONObject? =
        manda(Request.Builder().url(documenti(nome).build()).build())?.takeIf { it.codice == 200 }?.corpo?.optJSONObject("fields")?.let(::daFirestore)

    /** → vero se il documento adesso c'è; falso se ce n'era già uno con quel nome. */
    suspend fun crea(raccolta: String, nome: String, campi: JSONObject): Boolean? {
        val corpo = JSONObject().put("fields", campi)
        val risposta = conIdentita { Request.Builder().url(documenti(raccolta).addQueryParameter("documentId", nome).build()).post(corpo.inCorpo()) }
        return when (risposta?.codice) { 200 -> true; 409 -> false; else -> null }
    }

    private fun documenti(nome: String) = dove.archivio.newBuilder().addPathSegments(nome).addQueryParameter("key", CHIAVE_PUBBLICA)

    private suspend fun conIdentita(richiesta: () -> Request.Builder): Risposta? {
        suspend fun prova(nuovo: Boolean) = identita(nuovo)?.let { manda(richiesta().header("Authorization", "Bearer $it").build()) }
        val prima = prova(nuovo = false)
        return if (prima?.codice == 401) prova(nuovo = true) else prima
    }

    private suspend fun identita(nuova: Boolean): String? = unoAllaVolta.withLock {
        if (nuova) gettone = null
        gettone?.takeIf { adesso() < scade }?.let { return it }
        val segreto = custodia.leggi()
        val risposta = if (segreto == null) null else {
            // Rifiutata, quell'identità non esiste più. Se non ci si è arrivati invece si tiene: rifarla farebbe perdere il posto.
            val r = manda(Request.Builder().url(conChiave(dove.rinnovo)).post(FormBody.Builder().add("grant_type", "refresh_token").add("refresh_token", segreto).build()).build())
            if (r == null || r.codice != 200 && r.codice != 400) return null
            r.takeIf { it.codice == 200 }
        } ?: manda(Request.Builder().url(conChiave(dove.identita)).post(JSONObject().put("returnSecureToken", true).inCorpo()).build())
        val corpo = risposta?.takeIf { it.codice == 200 }?.corpo ?: return null
        fun campo(vararg nomi: String) = nomi.firstNotNullOfOrNull { corpo.optString(it).ifEmpty { null } }
        campo("refresh_token", "refreshToken")?.takeIf { it != segreto }?.let(custodia::scrivi)
        scade = adesso() + ((campo("expires_in", "expiresIn")?.toLongOrNull() ?: 3_600) - 60) * 1_000
        campo("id_token", "idToken").also { gettone = it }
    }

    private fun conChiave(dove: HttpUrl) = dove.newBuilder().addQueryParameter("key", CHIAVE_PUBBLICA).build()
    private fun JSONObject.inCorpo(): RequestBody = toString().toRequestBody(JSON)

    private suspend fun manda(richiesta: Request): Risposta? = suspendCancellableCoroutine { attesa ->
        val chiamata = http.newCall(richiesta)
        attesa.invokeOnCancellation { chiamata.cancel() }
        chiamata.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (attesa.isActive) attesa.resume(null) }
            override fun onResponse(call: Call, response: Response) {
                val letta = runCatching { response.use { Risposta(it.code, runCatching { JSONObject(it.body.string()) }.getOrNull()) } }.getOrNull()
                if (attesa.isActive) attesa.resume(letta)
            }
        })
    }

    private companion object {
        val JSON = "application/json".toMediaType()

        /** Pubblica: dice solo di quale progetto si parla. La stessa di `src/main/auth/config.js`. */
        const val CHIAVE_PUBBLICA = "AIzaSyDN_fpshLW_K78QLV0MMiX1gd-OfO7x-CY"
    }
}

/** `{ "x": { "stringValue": "…" } }` → `{ "x": "…" }`. */
internal fun daFirestore(campi: JSONObject): JSONObject = JSONObject().also { tutto -> campi.keys().forEach { tutto.put(it, valore(campi.getJSONObject(it))) } }

private fun valore(v: JSONObject): Any? {
    val tipo = v.keys().asSequence().firstOrNull() ?: return JSONObject.NULL
    return when (tipo) {
        "mapValue" -> daFirestore(v.getJSONObject(tipo).optJSONObject("fields") ?: JSONObject())
        "arrayValue" -> org.json.JSONArray().also { elenco ->
            val valori = v.getJSONObject(tipo).optJSONArray("values") ?: return@also
            for (i in 0 until valori.length()) elenco.put(valore(valori.getJSONObject(i)))
        }
        "nullValue" -> JSONObject.NULL
        else -> v.get(tipo)
    }
}
