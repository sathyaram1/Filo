package red.filo.app.aree.browser

import android.util.Log
import java.io.BufferedReader
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

/** Le liste di `src/main/services/adblock.js`, uguali a quelle del PC (sentinella in tests/unit/android.test.mjs). */
val LISTE = listOf(
    "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts",
    "https://easylist.to/easylist/easylist.txt",
    "https://easylist-downloads.adblockplus.org/easylistitaly.txt",
    "https://raw.githubusercontent.com/easylist/listefr/master/liste_fr.txt",
)

/** Domini di servizi veri: bloccarli romperebbe siti interi, e vincono sulle liste. */
val MAI_BLOCCATI: Set<String> =
    """
    google.com gstatic.com googleapis.com youtube.com ytimg.com facebook.com fbcdn.net instagram.com whatsapp.com microsoft.com
    live.com office.com bing.com windows.net apple.com icloud.com amazon.com amazonaws.com cloudflare.com cloudfront.net akamai.net
    akamaihd.net jsdelivr.net unpkg.com github.com githubusercontent.com wikipedia.org mozilla.org twitter.com x.com twimg.com
    linkedin.com reddit.com paypal.com stripe.com duckduckgo.com
    """.split(Regex("\\s+")).filter { it.isNotEmpty() }.toSet()

/** Le opzioni di una riga che dicono quale richiesta fermare: con altre il dominio intero non si blocca. */
val OPZIONI_DI_RETE: Set<String> =
    """
    third-party 3p first-party 1p popup document doc subdocument frame script image stylesheet css object xmlhttprequest xhr media
    font websocket ping other all important match-case
    """.split(Regex("\\s+")).filter { it.isNotEmpty() }.toSet()

private val REGOLA = Regex("^([a-z0-9_-]+(?:\\.[a-z0-9_-]+)+)\\^(?:\\$(.*))?$", RegexOption.IGNORE_CASE)
private val DOMINIO = Regex("^[a-z0-9_.-]+\\.[a-z0-9-]{2,}$")
private val SPAZI = Regex("\\s+")

/** I domini da fermare che ci sono in una riga di lista: di solito uno, un file hosts può averne di più. */
fun dominiDi(riga: String): List<String> {
    val r = riga.trim()
    if (r.isEmpty() || r[0] == '!' || r[0] == '[' || r.startsWith("@@") || "##" in r || "#@#" in r || "#?#" in r) return emptyList()
    if (r.startsWith("||")) {
        val (dominio, opzioni) = REGOLA.find(r.drop(2))?.destructured ?: return emptyList()
        return if (fermaTutto(opzioni)) listOfNotNull(pulito(dominio)) else emptyList()
    }
    if (!r.startsWith("0.0.0.0") && !r.startsWith("127.0.0.1")) return emptyList()
    val dominio = r.substringBefore('#').trim().split(SPAZI).getOrNull(1) ?: return emptyList()
    return listOfNotNull(pulito(dominio).takeIf { dominio != "localhost" })
}

private fun fermaTutto(opzioni: String): Boolean = opzioni.isEmpty() || opzioni.lowercase().split(',').map { it.trim() }.filter { it.isNotEmpty() }.all { o ->
    val nome = o.removePrefix("~")
    if ('=' in nome) nome.substringBefore('=').let { it == "domain" || it == "from" } && nome.substringAfter('=').split('|').all { it.startsWith("~") }
    else nome in OPZIONI_DI_RETE
}

private fun pulito(dominio: String): String? = dominio.lowercase().removePrefix("*.").removePrefix("www.").takeIf(DOMINIO::matches)

/** I domini come numeri: duecentomila nomi peserebbero quindici mega di memoria, così uno e mezzo. */
class Domini(numeri: Collection<Long>) {
    private val ordinati = numeri.toLongArray().also { it.sort() }
    val quanti get() = ordinati.size

    fun ferma(ospite: String): Boolean = suffissi(ospite).toList().let { nomi -> nomi.none { it in MAI_BLOCCATI } && nomi.any { ordinati.binarySearch(numero(it)) >= 0 } }

    fun scrivi(file: File) {
        val accanto = File(file.path + ".nuovo")
        DataOutputStream(accanto.outputStream().buffered()).use { ordinati.forEach(it::writeLong) }
        if (!accanto.renameTo(file)) throw IOException("La lista non si salva")
    }

    companion object {
        fun leggi(file: File): Domini = DataInputStream(file.inputStream().buffered()).use { da -> Domini(List((file.length() / 8).toInt()) { da.readLong() }) }

        fun numero(dominio: String): Long {
            var h = -3750763034362895579L
            for (c in dominio) h = (h xor c.code.toLong()) * 1099511628211L
            return h
        }
    }
}

/** Il blocco di pubblicità e tracciamento: le liste si scaricano una volta la settimana, e senza rete valgono quelle di prima. */
class Blocco(
    private val file: File,
    private val rete: OkHttpClient = OkHttpClient(),
    private val liste: List<String> = LISTE,
    private val aConsumo: () -> Boolean = { false },
    private val adesso: () -> Long = System::currentTimeMillis,
) {
    @Volatile
    private var domini: Domini? = null
    private val uno = Mutex()

    /** Si chiama quando si apre una pagina: chi non naviga non scarica niente. */
    suspend fun prepara() {
        if (!uno.tryLock()) return
        try {
            withContext(Dispatchers.IO) {
                if (domini == null && file.exists()) domini = runCatching { Domini.leggi(file) }.getOrNull()
                val eta = adesso() - file.lastModified()
                // La prima volta scende con qualunque rete: sono pochi mega, meno della pubblicità di una mattina.
                if (domini == null || eta > SETTIMANA && !aConsumo() || eta > 4 * SETTIMANA) scarica()
            }
        } finally {
            uno.unlock()
        }
    }

    private fun scarica() {
        val numeri = HashSet<Long>()
        var arrivate = 0
        for (lista in liste) {
            try {
                rete.newCall(Request.Builder().url(lista).build()).execute().use { r ->
                    if (!r.isSuccessful) throw IOException("${r.code}")
                    leggi(r.body.charStream().buffered(), numeri)
                }
                arrivate++
            } catch (e: IOException) {
                Log.w("Browser", "Lista non scaricata", e)
            }
        }
        // Una lista che manca non deve far tornare metà della pubblicità: si tiene ciò che c'era, e si riprova alla prossima pagina.
        if (numeri.isEmpty() || domini != null && arrivate < liste.size) return
        val nuovi = Domini(numeri)
        runCatching { nuovi.scrivi(file) }.onFailure { Log.w("Browser", "Lista non salvata", it) }
        domini = nuovi
    }

    private fun leggi(da: BufferedReader, in_: MutableSet<Long>) {
        var letti = 0L
        while (true) {
            val riga = da.readLine() ?: return
            letti += riga.length + 1
            if (letti > MASSIMO) return Unit.also { Log.w("Browser", "Una lista supera ${MASSIMO / 1_048_576} MB: il resto non si legge") }
            dominiDi(riga).forEach { in_ += Domini.numero(it) }
        }
    }

    /** Se [ospite], chiesto da una pagina di [pagina], si ferma. Un sito aperto apposta non si blocca da sé. */
    fun ferma(ospite: String, pagina: String): Boolean {
        if (ospite.isEmpty() || ospite == pagina || ospite.endsWith(".$pagina")) return false
        return domini?.ferma(ospite) == true
    }

    private companion object {
        const val SETTIMANA = 7 * 24 * 3_600_000L
        const val MASSIMO = 16L * 1024 * 1024
    }
}
