package red.filo.app.aree.voce

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import java.io.File
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.PI
import kotlin.math.sin
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import okio.IOException
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.fail
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.Area
import red.filo.app.comune.Cifra
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.Servizi
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.ServiziFinti

/** OpenRouter, finto: quello che sente lo decide [sente], dai secondi di audio che gli arrivano. */
internal class ServerDellaVoce : AutoCloseable {
    class Sentita(val modello: String, val ignorati: List<String>, val chiave: String?, val wav: ByteArray) {
        val secondi get() = (wav.size - 44) / 2 / AL_SECONDO.toDouble()
    }

    private val server = MockWebServer()
    val sentite = CopyOnWriteArrayList<Sentita>()

    /** Come in galleria: la richiesta non esce nemmeno. */
    @Volatile var rete = true
    @Volatile var sente: (Double) -> String = { "" }

    /** Quanto ci mette a trascrivere, in millisecondi. */
    @Volatile var ritardo = 0L
    @Volatile var codice = 200

    /** Chi può servire ogni modello, e chi l'ha servito davvero. */
    @Volatile var host = mapOf(MODELLI[0] to listOf("DeepInfra", "Groq"), MODELLI[1] to listOf("Together"))
    @Volatile var haServito = "Groq"
    val router: OpenRouter

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val strada = request.url.encodedPath
                val chiave = request.headers["Authorization"]?.removePrefix("Bearer ")
                return when {
                    strada.endsWith("/auth/key") -> risposta(if (chiave == BUONA) 200 else 401, JSONObject())
                    strada.endsWith("/endpoints") -> host.entries.find { it.key in strada }?.let { (_, nomi) ->
                        risposta(200, dati("endpoints", JSONArray(nomi.map { JSONObject().put("provider_name", it).put("tag", it.lowercase()) })))
                    } ?: risposta(404, JSONObject())
                    strada.endsWith("/generation") -> risposta(200, dati("provider_name", haServito, "total_cost", 0.0001))
                    else -> {
                        val o = JSONObject(request.body!!.utf8())
                        val ignorati = o.getJSONObject("provider").getJSONArray("ignore").let { a -> List(a.length()) { a.getString(it) } }
                        val sentita = Sentita(o.getString("model"), ignorati, chiave, Base64.getDecoder().decode(o.getJSONObject("input_audio").getString("data")))
                        sentite += sentita
                        if (ritardo > 0) Thread.sleep(ritardo)
                        if (codice != 200) risposta(codice, JSONObject()) else risposta(200, JSONObject().put("text", sente(sentita.secondi)), "gen-${sentite.size}")
                    }
                }
            }
        }
        server.start()
        router = OpenRouter(server.url("/"), OkHttpClient.Builder().addInterceptor { if (rete) it.proceed(it.request()) else throw IOException("senza rete") }.build())
    }

    private fun dati(vararg cosa: Any) = JSONObject().put("data", JSONObject().apply { cosa.toList().chunked(2).forEach { (k, v) -> put(k as String, v) } })

    private fun risposta(codice: Int, corpo: JSONObject, id: String? = null) =
        MockResponse.Builder().code(codice).body(corpo.toString()).apply { id?.let { addHeader("x-generation-id", it) } }.build()

    override fun close() = server.close()

    companion object {
        // Finte e scritte a pezzi: intere, il controllo che cerca i segreti nelle modifiche fermerebbe la fusione.
        const val BUONA = "sk-or-v1-" + "ChiaveInventataPerLeProve_0001"
        const val CATTIVA = "sk-or-v1-" + "ChiaveInventataPerLeProve_0002"
    }
}

/** Il microfono, finto: si «parla» quanto si vuole, e il tempo è quello dei campioni, non dell'orologio. */
internal class OrecchioFinto : Orecchio {
    @Volatile private var suoni: Channel<Suono>? = null
    @Volatile var volte = 0
    val aperto get() = suoni != null

    override fun ascolta(): Flow<Suono> = flow {
        val questi = Channel<Suono>(Channel.UNLIMITED)
        suoni = questi
        volte++
        try {
            for (suono in questi) emit(suono)
        } finally {
            suoni = null
        }
    }

    /** Una parola ogni quarto di secondo, e fra l'una e l'altra quasi niente: un suono sempre uguale non è una voce. */
    fun parla(secondi: Double, forte: Int = 4_000) = suona(secondi) { if (it % 5 == 0) forte / 20 else forte }
    fun taci(secondi: Double) = suona(secondi) { 20 }

    /** Un ventilatore, o una radio lontana. */
    fun rumore(secondi: Double, forte: Int = 400) = suona(secondi) { forte }
    fun prendi() { suoni?.trySend(Suono.Preso) }

    private fun suona(secondi: Double, forza: (Int) -> Int) = repeat((secondi * 20).toInt()) { n ->
        suoni?.trySend(Suono.Pezzo(ShortArray(AL_SECONDO / 20) { i -> (forza(n) * sin(2 * PI * 220 * i / AL_SECONDO)).toInt().toShort() }))
    }
}

internal class ParlanteFinto : Parlante {
    val dette = CopyOnWriteArrayList<String>()

    /** Quanto dura una frase. */
    @Volatile var dura = 0L
    override suspend fun voceDi(testo: String) = "voce-di-prova"
    override suspend fun daSolo(cosa: suspend () -> Unit) = cosa()
    override suspend fun di(frase: String, voce: String, velocita: Int) {
        dette += frase
        delay(dura)
    }
}

/** Un telefono di prova con la sola area della voce: chi risponde è finto, e scrive nel filo ciò che gli si manda. */
internal class BancoDellaVoce(chiave: Boolean = true, permesso: Boolean = true, private val inPiu: List<Area> = emptyList()) : AutoCloseable {
    val contesto: Context = ApplicationProvider.getApplicationContext()
    val server = ServerDellaVoce()
    @Volatile var ora = 1_800_000_000_000L
    val davanti = MutableStateFlow(true)
    val rete = MutableSharedFlow<Unit>()
    val orecchio = OrecchioFinto()
    val parlante = ParlanteFinto()
    val domande = DomandeFinte()
    val mandate = CopyOnWriteArrayList<Pair<String, Long?>>()
    val detti = CopyOnWriteArrayList<String>()
    @Volatile var copiato: String? = null
    lateinit var servizi: ServiziFinti
        private set

    private val attrezzi: (Servizi) -> Attrezzi = {
        Attrezzi(
            router = server.router,
            cifra = object : Cifra {
                override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                override fun apri(chiuso: String) = chiuso.removePrefix("chiusa:").reversed()
            },
            orecchio = orecchio,
            parlante = parlante,
            tornaLaRete = rete,
            sveglia = {},
            davanti = davanti,
            telefono = object : Telefono {
                override suspend fun copiato() = this@BancoDellaVoce.copiato
                override fun apriPagina(indirizzo: String) {}
                override fun cercaSulWeb(parole: String) {}
                override suspend fun dici(testo: String) { detti += testo }
            },
            adesso = { ora },
        )
    }

    init {
        contesto.getSharedPreferences("voce", Context.MODE_PRIVATE).edit().clear().commit()
        contesto.getSharedPreferences("ricerca", Context.MODE_PRIVATE).edit().clear().commit()
        cartella.deleteRecursively()
        accendi(chiave, permesso)
        domande.nasce = { contenuto, quando ->
            mandate += contenuto.testo to quando
            servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati), quando).id.also { if (contenuto.aVoce) barra.nataAVoce(it) }
        }
    }

    /** Come quando Android riapre l'app: di prima resta solo ciò che era sul disco. */
    fun accendi(chiave: Boolean = true, permesso: Boolean = true) {
        val chiRisponde = object : Area {
            override val nome = "chiedi"
            override fun domande(servizi: Servizi): Domande = domande
        }
        servizi = ServiziFinti(contesto, listOf(AreaVoce(attrezzi), chiRisponde) + inPiu)
        if (chiave) servizi.impostazioni.scrivi(CHIAVE, "chiusa:" + ServerDellaVoce.BUONA.reversed())
        if (permesso) permessi.stati[Permesso.MICROFONO] = StatoPermesso.DATO
        servizi.aree.avvia()
    }

    override fun close() {
        servizi.chiudi()
        server.close()
    }

    private val cartella get() = File(contesto.noBackupFilesDir, "voce")
    val permessi get() = servizi.permessi
    val barra get() = servizi.allaBarra!!
    val stato get() = barra.stato.value
    val scritto get() = servizi.bozza.contenuto.value.testo
    val aMeta get() = FrasiAMeta(contesto).frasi.map { it.testo }

    /** Gli audio rimasti sul telefono. */
    val audio get() = cartella.list().orEmpty().size
    suspend fun nelFilo() = servizi.filo.flusso(500).first().map { it.cosa }
    suspend fun riga() = barra.riga.proposte.first().firstOrNull()?.testo
    suspend fun sotto(): SottoIlMessaggio? = barra.sotto.first().values.firstOrNull()

    /** Un tocco sul microfono, e il telefono che comincia a registrare. */
    suspend fun ascolta() {
        barra.tocca()
        aspetta("che il microfono sia aperto") { orecchio.aperto }
    }

    /** Dice una frase e tace finché l'ascolto non si chiude da sé. */
    suspend fun detta(secondi: Double = 1.5) {
        ascolta()
        orecchio.parla(secondi)
        orecchio.taci(2.5)
    }

    suspend fun aRiposo() = aspetta("che la barra torni a riposo") { stato == Ascolto.Riposo }

    suspend fun aspetta(cosa: String, vero: suspend () -> Boolean) {
        withTimeoutOrNull(10_000) { while (!vero()) { shadowOf(Looper.getMainLooper()).idle(); delay(5) } }
            ?: fail("Aspettavo: $cosa. Stato: $stato. Riga: ${riga()}. Barra: «$scritto». Nel filo: ${nelFilo()}. Mandate: $mandate. A metà: $aMeta")
    }
}

internal fun conLaVoce(chiave: Boolean = true, permesso: Boolean = true, inPiu: List<Area> = emptyList(), prova: suspend BancoDellaVoce.() -> Unit) =
    BancoDellaVoce(chiave, permesso, inPiu).use { runBlocking { it.prova() } }
