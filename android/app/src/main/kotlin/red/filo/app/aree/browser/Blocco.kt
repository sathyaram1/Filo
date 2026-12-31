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

/** Il dominio da fermare scritto in una riga di lista, se ce n'è uno. */
fun dominioDi(riga: String): String? {
    val r = riga.trim()
    if (r.isEmpty() || r[0] == '!' || r[0] == '[' || r.startsWith("@@") || "##" in r || "#@#" in r || "#?#" in r) return null
    if (r.startsWith("||")) {
        val (dominio, opzioni) = REGOLA.find(r.drop(2))?.destructured ?: return null
        return if (fermaTutto(opzioni)) pulito(dominio) else null
    }
    if (!r.startsWith("0.0.0.0 ") && !r.startsWith("127.0.0.1 ")) return null
    return r.substringBefore('#').trim().split(SPAZI).getOrNull(1)?.let(::pulito)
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
    operator fun contains(dominio: String): Boolean = ordinati.binarySearch(numero(dominio)) >= 0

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
    private val cartella: File,
    private val rete: OkHttpClient = OkHttpClient(),
    private val liste: List<String> = LISTE,
    private val aConsumo: () -> Boolean = { false },
    private val adesso: () -> Long = System::currentTimeMillis,
) {
    /** Una per lista, ognuna col suo file e la sua età: quella che non arriva non tiene indietro le altre. */
    @Volatile
    private var domini: Map<String, Domini> = emptyMap()
    private val mancate = mutableMapOf<String, Long>()
    private val uno = Mutex()

    /** Si chiama quando si apre una pagina: chi non naviga non scarica niente. */
    suspend fun prepara() {
        if (!uno.tryLock()) return
        try {
            withContext(Dispatchers.IO) {
                cartella.mkdirs()
                for (lista in liste) {
                    val file = File(cartella, "${Domini.numero(lista)}")
                    if (lista !in domini && file.exists()) runCatching { Domini.leggi(file) }.onSuccess { domini += lista to it }
                    val eta = adesso() - file.lastModified()
                    // La prima volta scende con qualunque rete: sono pochi mega, meno della pubblicità di una mattina.
                    val vuole = lista !in domini || eta > SETTIMANA && !aConsumo() || eta > 4 * SETTIMANA
                    // Se non ce n'è nessuna si ritenta a ogni pagina. Una sola che manca non deve consumare a ogni pagina.
                    val aspetta = domini.isNotEmpty() && adesso() - (mancate[lista] ?: Long.MIN_VALUE / 2) < GIORNO
                    if (vuole && !aspetta) scarica(lista, file)
                }
            }
        } finally {
            uno.unlock()
        }
    }

    private fun scarica(lista: String, file: File) {
        try {
            val nuovi = rete.newCall(Request.Builder().url(lista).build()).execute().use { r ->
                if (!r.isSuccessful) throw IOException("${r.code}")
                Domini(leggi(r.body.charStream().buffered()))
            }
            domini += lista to nuovi
            mancate -= lista
            nuovi.scrivi(file)
            file.setLastModified(adesso())
        } catch (e: IOException) {
            mancate[lista] = adesso()
            Log.w("Browser", "Lista non scaricata", e)
        }
    }

    private fun leggi(da: BufferedReader): Set<Long> {
        val numeri = HashSet<Long>()
        var letti = 0L
        while (true) {
            val riga = da.readLine() ?: break
            letti += riga.length + 1
            if (letti > MASSIMO) throw IOException("Una lista supera ${MASSIMO / 1_048_576} MB")
            dominioDi(riga)?.let { numeri += Domini.numero(it) }
        }
        // La pagina d'accesso di una rete pubblica arriva come fosse la lista.
        return numeri.ifEmpty { throw IOException("Una lista senza domini") }
    }

    /**
     * Se [ospite], chiesto da una pagina di [pagina], si ferma. Un sito aperto apposta non si blocca da sé: se è in lista lui,
     * passano anche le sue parti. Una sua parte che in lista ci sta col suo nome si ferma.
     */
    fun ferma(ospite: String, pagina: String): Boolean {
        val nomi = suffissi(ospite).toList()
        if (nomi.any { it in MAI_BLOCCATI }) return false
        val suoi = suffissi(pagina).toSet()
        return nomi.any { nome -> nome !in suoi && domini.values.any { nome in it } }
    }

    private companion object {
        const val GIORNO = 24 * 3_600_000L
        const val SETTIMANA = 7 * GIORNO
        const val MASSIMO = 16L * 1024 * 1024
    }
}
