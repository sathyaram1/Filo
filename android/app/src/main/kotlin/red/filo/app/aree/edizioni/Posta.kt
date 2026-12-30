package red.filo.app.aree.edizioni

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.CHIAVE_PUBBLICA_DEL_SERVER
import red.filo.app.comune.DOCUMENTI_DEL_SERVER

/** Porta una segnalazione dove arrivano quelle del Filo per computer (`src/shared/feedback.js`). Non dice chi la manda. */
internal class Posta(private val dove: HttpUrl = DOCUMENTI_DEL_SERVER, http: OkHttpClient = OkHttpClient()) {
    enum class Esito { ARRIVATA, RIPROVA, RIFIUTATA }

    private val http = http.newBuilder().followRedirects(false).followSslRedirects(false).callTimeout(20, TimeUnit.SECONDS).build()

    suspend fun manda(id: String, campi: JSONObject): Esito = withContext(Dispatchers.IO) {
        try {
            val tutti = JSONObject(campi.toString())
            numero()?.let { tutti.put("seq", JSONObject().put("integerValue", "$it")).put("subSeq", JSONObject().put("integerValue", "0")) }
            val nome = dove.encodedPath.removePrefix("/v1/").removeSuffix("/").replace("%28", "(").replace("%29", ")")
            val ore = JSONArray(listOf("createdAt", "updatedAt").map { JSONObject().put("fieldPath", it).put("setToServerValue", "REQUEST_TIME") })
            val scrive = JSONObject().put("update", JSONObject().put("name", "$nome/feedback/$id").put("fields", tutti))
                .put("currentDocument", JSONObject().put("exists", false)).put("updateTransforms", ore)
            val dove = "${dove.toString().removeSuffix("/")}:commit?key=$CHIAVE_PUBBLICA_DEL_SERVER"
            val corpo = JSONObject().put("writes", JSONArray().put(scrive)).toString().toRequestBody(JSON)
            when (http.newCall(Request.Builder().url(dove).post(corpo).build()).execute().use { it.code }) {
                // 409: c'è già. La volta prima era arrivata, e a perdersi è stata la risposta.
                200, 409 -> Esito.ARRIVATA
                408, 429, in 500..599 -> Esito.RIPROVA
                else -> Esito.RIFIUTATA
            }
        } catch (_: IOException) {
            Esito.RIPROVA
        }
    }

    /** Il prossimo numero, come se lo prende il PC: se un altro lo prende intanto si rilegge. Nullo: parte senza, e il server la tiene lo stesso. */
    private fun numero(): Long? {
        repeat(5) {
            val conto = dove.newBuilder().addPathSegments("counters/feedbackSeq").addQueryParameter("key", CHIAVE_PUBBLICA_DEL_SERVER)
            val adesso = http.newCall(Request.Builder().url(conto.build()).build()).execute().use { r -> if (r.isSuccessful) runCatching { JSONObject(r.body.string()) }.getOrNull() else null } ?: return null
            val nuovo = (adesso.optJSONObject("fields")?.optJSONObject("value")?.optString("integerValue")?.toLongOrNull() ?: return null) + 1
            val scrive = conto.addQueryParameter("updateMask.fieldPaths", "value").addQueryParameter("currentDocument.updateTime", adesso.optString("updateTime")).build()
            val corpo = JSONObject().put("fields", JSONObject().put("value", JSONObject().put("integerValue", "$nuovo"))).toString().toRequestBody(JSON)
            when (http.newCall(Request.Builder().url(scrive).patch(corpo).build()).execute().use { it.code }) {
                200 -> return nuovo
                400, 409, 412 -> Unit
                else -> return null
            }
        }
        return null
    }

    private companion object {
        val JSON = "application/json".toMediaType()
    }
}
