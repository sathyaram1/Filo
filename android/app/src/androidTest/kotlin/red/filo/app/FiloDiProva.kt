package red.filo.app

import android.app.Application
import android.content.Context
import androidx.test.runner.AndroidJUnitRunner
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import red.filo.app.aree.AREE
import red.filo.app.aree.chiedi.Anthropic
import red.filo.app.aree.chiedi.AreaChiedi
import red.filo.app.aree.chiedi.Attrezzi
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.chiedi.attrezziVeri
import red.filo.app.aree.ingresso.AreaIngresso
import red.filo.app.aree.ingresso.Ingresso
import red.filo.app.aree.ingresso.Attrezzi as AttrezziDelPosto
import red.filo.app.aree.ingresso.attrezziVeri as attrezziVeriDelPosto

/** Sul telefono finto l'app è quella vera, tranne chi risponde e chi dà il posto: nessuna prova deve poter spendere, né dipendere da Internet. */
class Corridore : AndroidJUnitRunner() {
    override fun newApplication(cl: ClassLoader?, className: String?, context: Context?): Application = super.newApplication(cl, FiloDiProva::class.java.name, context)
}

class FiloDiProva : FiloApp() {
    override val elenco = AREE.map { area ->
        when {
            area === Chiedi -> AreaChiedi { s ->
                attrezziVeri(s).run { Attrezzi(Anthropic(http = rispondeSempre), Anthropic(Anthropic.OPENROUTER, rispondeSempre, delPosto = true), cifra, tornaLaRete, sveglia, avvisi, davanti, telefono) }
            }
            area === Ingresso -> AreaIngresso { s -> attrezziVeriDelPosto(s).run { AttrezziDelPosto(indirizzi, unPostoCe, versione, cifra, tornaLaRete, davanti, telefono, avvisa, sottofondo) } }
            else -> area
        }
    }
}

/** Ogni domanda riceve questa risposta, e ogni chiave va bene. */
internal const val RISPOSTA_FINTA = "La Luna dista in media 384.400 km."

private fun Interceptor.Chain.rispondi(corpo: String, tipo: String = "application/json", codice: Int = 200) =
    Response.Builder().request(request()).protocol(Protocol.HTTP_1_1).code(codice).message("OK").body(corpo.toResponseBody(tipo.toMediaType())).build()

private val rispondeSempre = OkHttpClient.Builder().addInterceptor { catena ->
    val eventi = listOf(
        """{"type":"message_start","message":{"provider":"Anthropic","usage":{"input_tokens":900,"output_tokens":1}}}""",
        """{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}""",
        """{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"$RISPOSTA_FINTA"}}""",
        """{"type":"content_block_stop","index":0}""",
        """{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":20}}""",
        """{"type":"message_stop"}""",
    )
    if (catena.request().url.encodedPath.endsWith("/models")) catena.rispondi("{}") else catena.rispondi(eventi.joinToString("") { "data: $it\n\n" }, "text/event-stream")
}.build()

/** Il server di Filo quando c'è posto. */
private val unPostoCe = OkHttpClient.Builder().addInterceptor { catena ->
    when (catena.request().url.pathSegments.last()) {
        "accounts:signUp" -> catena.rispondi("""{"idToken":"finto","refreshToken":"finto","expiresIn":"3600"}""")
        "token" -> catena.rispondi("""{"id_token":"finto","refresh_token":"finto","expires_in":"3600"}""")
        "walletRedeem" -> catena.rispondi("""{"result":{"status":"ok","key":"sk-or-v1-${"inventataperleprove"}"}}""")
        "walletState" -> catena.rispondi("""{"result":{"posto":"si","sogliaLeggera":90}}""")
        "key" -> catena.rispondi("""{"data":{"limit":1,"limit_remaining":0.6,"limit_reset":"weekly"}}""")
        else -> catena.rispondi("{}", codice = 404)
    }
}.build()
