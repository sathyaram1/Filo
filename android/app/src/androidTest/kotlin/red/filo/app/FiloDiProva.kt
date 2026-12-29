package red.filo.app

import android.app.Application
import android.content.Context
import androidx.test.runner.AndroidJUnitRunner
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

/** Sul telefono finto l'app è quella vera, tranne Anthropic: nessuna prova deve poter spendere, né dipendere da Internet. */
class Corridore : AndroidJUnitRunner() {
    override fun newApplication(cl: ClassLoader?, className: String?, context: Context?): Application = super.newApplication(cl, FiloDiProva::class.java.name, context)
}

class FiloDiProva : FiloApp() {
    override val elenco = AREE.map { area ->
        if (area !== Chiedi) area else AreaChiedi { s -> attrezziVeri(s).run { Attrezzi(anthropicFinta(), cifra, tornaLaRete, sveglia, avvisi, davanti, telefono) } }
    }
}

/** Ogni domanda riceve questa risposta, e ogni chiave va bene. */
internal const val RISPOSTA_FINTA = "La Luna dista in media 384.400 km."

private fun anthropicFinta() = Anthropic(
    http = OkHttpClient.Builder().addInterceptor { catena ->
        val eventi = listOf(
            """{"type":"message_start","message":{"usage":{"input_tokens":900,"output_tokens":1}}}""",
            """{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}""",
            """{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"$RISPOSTA_FINTA"}}""",
            """{"type":"content_block_stop","index":0}""",
            """{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":20}}""",
            """{"type":"message_stop"}""",
        )
        val modelli = catena.request().url.encodedPath.endsWith("/models")
        val corpo = if (modelli) "{}" else eventi.joinToString("") { "data: $it\n\n" }
        Response.Builder().request(catena.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
            .body(corpo.toResponseBody((if (modelli) "application/json" else "text/event-stream").toMediaType())).build()
    }.build(),
)
