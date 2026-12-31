package red.filo.app.aree.riquadro

import android.content.SharedPreferences
import androidx.core.content.edit
import java.io.IOException
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject

/**
 * L'ultimo buono, che resta anche senza rete. [corpo] nullo: non è mai arrivato. [quando]: di quando è. [falliti]: i tentativi
 * andati male dopo di lui, l'ultimo a [tentato].
 */
internal data class Dato(val corpo: JSONObject? = null, val quando: Long = 0, val scade: Long = 0, val falliti: Int = 0, val tentato: Long = 0) {
    /** Quando va richiesto: fallito, sempre meno spesso. */
    fun prossimo() = if (falliti == 0) scade else tentato + (Fonti.UN_MINUTO shl (falliti - 1).coerceAtMost(5))
}

/**
 * Meteo e quotazioni, da servizi gratuiti e senza account (30/12/2026). A nessuno arriva altro che la zona o la coppia di monete.
 * MET Norway: licenza CC BY 4.0, vuole un'app che dica chi è e che non richieda prima della scadenza. Frankfurter: i cambi della
 * Banca centrale europea, uno al giorno nei giorni di lavoro. Coinbase: il prezzo di adesso.
 */
internal class Fonti(
    private val ricordo: SharedPreferences,
    private val adesso: () -> Long,
    http: () -> OkHttpClient = { OkHttpClient() },
    private val meteo: HttpUrl = "https://api.met.no/weatherapi/locationforecast/2.0/compact".toHttpUrl(),
    private val valute: HttpUrl = "https://api.frankfurter.dev/v1/latest".toHttpUrl(),
    private val cripto: HttpUrl = "https://api.coinbase.com/v2/prices".toHttpUrl(),
) {
    private val http by lazy { http().newBuilder().followRedirects(false).followSslRedirects(false).callTimeout(15, TimeUnit.SECONDS).build() }
    private val unoAllaVolta = Mutex()
    private val _dati = MutableStateFlow(ricordo.all.mapNotNull { (chiave, testo) -> letto(testo)?.let { chiave to it } }.toMap())
    val dati: StateFlow<Map<String, Dato>> = _dati.asStateFlow()

    private fun letto(testo: Any?): Dato? = runCatching { JSONObject(testo as String).let { Dato(it.getJSONObject("corpo"), it.getLong("quando"), it.getLong("scade")) } }.getOrNull()

    /** Quelle che è ora di richiedere. [tornata]: è tornata la rete, e le fallite si riprovano subito. */
    suspend fun aggiorna(cose: List<Cosa>, tornata: Boolean = false) = unoAllaVolta.withLock {
        coroutineScope {
            cose.mapNotNull { c -> chiave(c)?.let { it to c } }.distinctBy { it.first }.filter { (chiave) ->
                val d = _dati.value[chiave] ?: return@filter true
                d.prossimo() <= adesso() || tornata && d.falliti > 0
            }.map { (chiave, cosa) -> async { chiedi(chiave, cosa) } }.awaitAll()
        }
        Unit
    }

    /** Fra quanto richiamare [aggiorna]. */
    fun fraQuanto(cose: List<Cosa>): Long = (cose.mapNotNull(::chiave).minOfOrNull { (_dati.value[it] ?: Dato()).prossimo() - adesso() } ?: Long.MAX_VALUE).coerceIn(5_000L, 30 * UN_MINUTO)

    private suspend fun chiedi(chiave: String, cosa: Cosa) {
        val richiesta = when (cosa) {
            is Cosa.Meteo -> meteo.newBuilder().addQueryParameter("lat", "${cosa.lat}").addQueryParameter("lon", "${cosa.lon}").build()
            is Cosa.Quotazione -> if (cosa.di in CRIPTO) cripto.newBuilder().addPathSegment("${cosa.di}-${cosa.valuta}").addPathSegment("spot").build()
            else valute.newBuilder().addQueryParameter("base", cosa.di).addQueryParameter("symbols", cosa.valuta).build()
            else -> return
        }
        val nuovo = manda(richiesta)?.let { (corpo, scade) -> runCatching { corpo.asciugato(cosa) }.getOrNull()?.let { Dato(it, adesso(), maxOf(adesso() + cosa.ogni(), minOf(scade ?: 0, adesso() + 6 * 60 * UN_MINUTO))) } }
        if (nuovo == null) return _dati.update { m -> m + (chiave to (m[chiave] ?: Dato()).let { it.copy(falliti = it.falliti + 1, tentato = adesso()) }) }
        _dati.update { m -> m + (chiave to nuovo) }
        // Le prove e i riquadri di prima non si accumulano.
        val vecchi = _dati.value.filterKeys { it != chiave }.entries.sortedByDescending { it.value.quando }.drop(RICORDATI - 1).map { it.key }
        ricordo.edit {
            putString(chiave, JSONObject().put("corpo", nuovo.corpo).put("quando", nuovo.quando).put("scade", nuovo.scade).toString())
            vecchi.forEach(::remove)
        }
    }

    /** La risposta, e fino a quando il servizio la dà per buona. */
    private suspend fun manda(dove: HttpUrl): Pair<JSONObject, Long?>? = suspendCancellableCoroutine { attesa ->
        val chiamata = http.newCall(Request.Builder().url(dove).header("User-Agent", CHI_SIAMO).build())
        attesa.invokeOnCancellation { chiamata.cancel() }
        chiamata.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (attesa.isActive) attesa.resume(null) }
            override fun onResponse(call: Call, response: Response) {
                val letta = runCatching {
                    response.use { r ->
                        if (r.code != 200 && r.code != 203) return@use null
                        val scade = r.header("Expires")?.let { e -> runCatching { ZonedDateTime.parse(e, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant().toEpochMilli() }.getOrNull() }
                        JSONObject(r.peekBody(PESO_MASSIMO).string()) to scade
                    }
                }.getOrNull()
                if (attesa.isActive) attesa.resume(letta)
            }
        })
    }

    internal companion object {
        const val UN_MINUTO = 60_000L
        private const val PESO_MASSIMO = 2_000_000L
        private const val RICORDATI = 20

        /** MET Norway rifiuta chi non dice come farsi scrivere. */
        private const val CHI_SIAMO = "Filo/1 (https://filo.red; hello@filo.red)"

        fun chiave(cosa: Cosa): String? = when (cosa) {
            is Cosa.Meteo -> "meteo ${cosa.lat} ${cosa.lon}"
            is Cosa.Quotazione -> "cambio ${cosa.di} ${cosa.valuta}"
            else -> null
        }

        private fun Cosa.ogni() = when {
            this is Cosa.Meteo -> 30 * UN_MINUTO
            this is Cosa.Quotazione && di in CRIPTO -> 10 * UN_MINUTO
            else -> 180 * UN_MINUTO
        }

        /** Se è passato il doppio del solito, o l'ultima volta non è arrivato, il dato dice di quand'è. */
        fun vecchio(cosa: Cosa, dato: Dato, adesso: Long) = dato.falliti > 0 || adesso - dato.quando > 2 * cosa.ogni()

        /** Solo ciò che si mostra: le ore del meteo fino a quando sono una per ora, il prezzo. Lancia se la risposta non è quella. */
        private fun JSONObject.asciugato(cosa: Cosa): JSONObject = when (cosa) {
            is Cosa.Meteo -> {
                val serie = getJSONObject("properties").getJSONArray("timeseries")
                val ore = JSONArray()
                for (i in 0 until minOf(serie.length(), 72)) {
                    val s = serie.getJSONObject(i)
                    val d = s.getJSONObject("data")
                    val segno = listOf("next_1_hours", "next_6_hours").firstNotNullOfOrNull { d.optJSONObject(it)?.optJSONObject("summary")?.optString("symbol_code") } ?: ""
                    ore.put(JSONArray().put(Instant.parse(s.getString("time")).toEpochMilli()).put(d.getJSONObject("instant").getJSONObject("details").getDouble("air_temperature")).put(segno.take(40)))
                }
                check(ore.length() > 0)
                JSONObject().put("ore", ore)
            }
            is Cosa.Quotazione -> {
                val c = optJSONObject("data")
                val valore = if (c != null) c.getString("amount").toDouble() else getJSONObject("rates").getDouble(cosa.valuta)
                check(valore > 0 && valore.isFinite())
                JSONObject().put("valore", valore).putOpt("giorno", if (c != null) null else getString("date").take(10))
            }
            else -> error("Non ha una fonte")
        }
    }
}
