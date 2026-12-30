package red.filo.app.aree.browser

import android.util.Base64
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

/** Le immagini dei siti, prese fuori dalla pagina: per darle a Filo e per salvarle. */
internal class Immagini(private val pagine: Pagine, rete: OkHttpClient = OkHttpClient()) {
    private val rete by lazy { rete.newBuilder().followRedirects(false).followSslRedirects(false).callTimeout(15, TimeUnit.SECONDS).build() }
    private val cartella get() = File(pagine.contesto.cacheDir, "pagine")

    /** Dove andrà la prossima: si sa prima che sia arrivata, e intanto la si può già trascinare. */
    fun posto(): File = File(cartella, UUID.randomUUID().toString())

    /** → falso se non è arrivata. */
    suspend fun scarica(indirizzo: String, agente: String?, dove: File): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            cartella.mkdirs()
            cartella.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > UN_ORA }?.forEach(File::delete)
            if (indirizzo.startsWith("data:")) {
                dove.writeBytes(Base64.decode(indirizzo.substringAfter(";base64,"), Base64.DEFAULT))
            } else {
                chiedi(indirizzo, agente, incognito = false).use { r ->
                    if (!r.isSuccessful) throw IOException("${r.code}")
                    dove.outputStream().use { su -> r.body.byteStream().copyTo(su) }
                }
            }
            dove.length() > 0
        }.getOrDefault(false)
    }

    /** Dove sta davvero, passati i rinvii. */
    suspend fun arrivo(indirizzo: String, agente: String?, incognito: Boolean): String =
        withContext(Dispatchers.IO) { runCatching { chiedi(indirizzo, agente, incognito).use { it.request.url.toString() } }.getOrDefault(indirizzo) }

    /** I rinvii si seguono da qui: a ogni sito vanno solo i suoi biscotti, e non quelli di chi ci ha mandato lì. */
    private fun chiedi(indirizzo: String, agente: String?, incognito: Boolean): Response {
        var dove = indirizzo
        repeat(RINVII) {
            val domanda = Request.Builder().url(dove)
            agente?.let { domanda.header("User-Agent", it) }
            pagine.biscotti(incognito)?.getCookie(dove)?.let { domanda.header("Cookie", it) }
            val risposta = rete.newCall(domanda.build()).execute()
            val poi = risposta.header("Location")?.takeIf { risposta.isRedirect }?.let { risposta.request.url.resolve(it) } ?: return risposta
            risposta.close()
            dove = poi.toString()
        }
        throw IOException("Troppi rinvii")
    }

    private companion object {
        const val RINVII = 6
        const val UN_ORA = 3_600_000L
    }
}
