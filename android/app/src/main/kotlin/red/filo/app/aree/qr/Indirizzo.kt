package red.filo.app.aree.qr

import android.icu.text.IDNA
import android.text.SpannableString
import android.text.style.URLSpan
import android.text.util.Linkify
import java.text.Normalizer
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.pulito

/**
 * Un indirizzo web letto da un codice, e ciò che se ne può dire guardandolo soltanto. Ciò che si mostra è ciò che si apre:
 * [url] è già nella forma che usa il browser. Che un sito sia buono non si dice mai, perché da qui non si sa.
 */
internal class Indirizzo private constructor(val url: HttpUrl) {
    /** Dal più grave. Il primo si legge nella riga, gli altri in testa al menu. */
    enum class Avviso { LETTERE, CHIOCCIOLA, INSTALLA, NUMERI, RIMANDA, ACCORCIATO, NON_PROTETTO }

    private val soloNumeri = ':' in url.host || url.host.substringAfterLast('.').let { it.all(Char::isDigit) || it.startsWith("0x") }

    /** Un apparecchio di casa: il modem, la stampante. Lì i numeri e l'assenza di protezione sono normali. */
    private val inCasa = url.host == "localhost" || url.host.endsWith(".local") || IN_CASA.containsMatchIn(url.host)

    /** Come si legge, lettere straniere comprese. */
    val host: String = (if ("xn--" in url.host) nelleSueLettere(url.host) else url.host).removePrefix("www.")

    /** La parte che qualcuno ha dovuto comprare: di «poste.it.verifica.com» è «verifica.com». */
    val dominio: String = if (soloNumeri) host else host.split('.').takeLast(comprato(url).split('.').size).joinToString(".")

    /** `https://www.paypal.com@altro.net` si legge come il primo e apre il secondo. */
    private val finto = listOf(url.username, url.password).firstOrNull { it.isNotBlank() }?.pulito()?.taglia(LUNGO)

    /** Dove rimanda un sito che si sa che rimanda (`google.com/url?q=…`): in fondo, se i rimandi sono uno dentro l'altro. */
    private val meta: Indirizzo? = RIMANDI.firstOrNull { it.riconosce(url) }?.porta(url)?.let(::di)?.let { it.meta ?: it }?.takeIf { comprato(it.url) != comprato(url) }

    val avvisi: List<Avviso> = buildList {
        if (imita(host) || meta?.avvisi?.contains(Avviso.LETTERE) == true) add(Avviso.LETTERE)
        if (finto != null) add(Avviso.CHIOCCIOLA)
        if (installa() || meta?.avvisi?.contains(Avviso.INSTALLA) == true) add(Avviso.INSTALLA)
        if (soloNumeri && !inCasa) add(Avviso.NUMERI)
        if (meta != null) add(Avviso.RIMANDA)
        if (url.host.removePrefix("www.") in ACCORCIATORI && url.encodedPath.length > 1 || TRACCIATORI.any { it.riconosce(url) }) add(Avviso.ACCORCIATO)
        if (!url.isHttps && !inCasa) add(Avviso.NON_PROTETTO)
    }

    /** L'host come sta nella riga: il pezzo che si taglia, se serve, è quello davanti, mai il dominio. */
    val inRiga: String = if (host.length <= LUNGO) host else "…" + host.takeLast(maxOf(dominio.length, LUNGO))

    val frase: String = when (avvisi.firstOrNull()) {
        null -> "Apri $inRiga"
        Avviso.LETTERE -> "Attenzione: ${if (imita(host)) inRiga else meta?.inRiga} usa lettere che ne imitano altre"
        Avviso.CHIOCCIOLA -> "Attenzione: sembra $finto ma porta a $inRiga"
        Avviso.INSTALLA -> "Attenzione: $inRiga vuole installare un'app"
        Avviso.NUMERI -> "Attenzione: $inRiga è un indirizzo di soli numeri, non si vede di chi è"
        Avviso.RIMANDA -> "Apri $inRiga · ti porta a ${meta?.inRiga}"
        Avviso.ACCORCIATO -> "Apri $inRiga · indirizzo accorciato, non si vede dove porta"
        Avviso.NON_PROTETTO -> "Apri $inRiga · non è protetto: altri possono leggere ciò che scrivi lì"
    }

    /** Ciò che nella frase pesa di più: il sito dove si finisce davvero. */
    val evidenza: String = if (meta != null && avvisi.first().let { it == Avviso.RIMANDA || it == Avviso.LETTERE && !imita(host) }) meta.dominio else dominio

    /** In testa al menu: l'indirizzo intero, com'è davvero scritto, e il perché di ogni avviso. */
    val perIntero: String get() = (listOf("$url".taglia(TANTO)) + avvisi.map(::spiega)).joinToString("\n")

    private fun spiega(avviso: Avviso) = when (avviso) {
        Avviso.LETTERE -> if ("xn--" in "$url") "Il nome vero è ${if ("xn--" in url.host) url.host else meta?.url?.host}: alcune lettere sembrano altre." else "Alcuni segni nel nome sembrano lettere e non lo sono."
        Avviso.CHIOCCIOLA -> "Ciò che sta prima della @ non è il sito: conta solo $dominio."
        Avviso.INSTALLA -> "Se lo apri scarica un'app da fuori del negozio."
        Avviso.NUMERI -> "Un sito che si fa riconoscere ha un nome."
        Avviso.RIMANDA -> "Apre $dominio, che ti manda subito a ${meta?.host}."
        Avviso.ACCORCIATO -> "Un indirizzo accorciato porta altrove, e dove si sa solo aprendolo."
        Avviso.NON_PROTETTO -> "Senza https una password scritta lì si può leggere lungo la strada."
    }

    private fun installa(): Boolean {
        fun String.programma() = trimEnd('.', ' ').lowercase().let { nome -> ESTENSIONI.any { nome.endsWith(".$it") } }
        return url.pathSegments.any { it.programma() } || (0 until url.querySize).any { url.queryParameterValue(it)?.programma() == true }
    }

    companion object {
        private const val LUNGO = 60
        private const val TANTO = 500
        private val ESTENSIONI = listOf("apk", "apks", "apkm", "xapk", "aab")
        private val IN_CASA = Regex("""^((10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+(\.\d+)?$|f[cd][0-9a-f]{2}:|fe80:)""")
        private val CON_NOME = Regex("^https?://", RegexOption.IGNORE_CASE)
        private val CON_SPAZI = Regex("""^https?://[^\s/?#]+[/?#][^\r\n]*$""", RegexOption.IGNORE_CASE)
        private val NUDO = Regex("""^(?:www\.\S+\.\S+|(?:[^\s./?#:@]+\.)+([^\s./?#:@]{2,})\.?(?::\d+)?(?:[/?#]\S*)?)$""", RegexOption.IGNORE_CASE)

        /** Nullo se [testo] non è un indirizzo web. Uno scritto senza `https://` si apre protetto. */
        fun leggi(testo: String): Indirizzo? {
            val pulito = testo.trim()
            // Uno spazio nel percorso ogni browser lo apre. Nel nome del sito, o prima di un altro indirizzo, è un testo.
            if (pulito.any { it.isWhitespace() } && (!CON_SPAZI.matches(pulito) || "://" in pulito.substringAfter(' '))) return null
            if (CON_NOME.containsMatchIn(pulito)) return pulito.toHttpUrlOrNull()?.let(::di)
            val fine = (NUDO.matchEntire(pulito) ?: return null).groupValues[1]
            return if (fine.isEmpty() || esiste(fine)) "https://$pulito".toHttpUrlOrNull()?.let(::di) else null
        }

        /** Un punto in fondo al nome è ammesso e porta allo stesso sito: si toglie qui, o ogni giudizio dovrebbe ricordarsene. */
        private fun di(url: HttpUrl): Indirizzo = Indirizzo(url.host.removeSuffix(".").let { if (it == url.host || it.isEmpty()) url else url.newBuilder().host(it).build() })

        /** Se un sito può finire così lo sa Android, col suo elenco: «menu.ristorante.fr» è un sito, la matricola «SN.1234.AB» no. */
        private fun esiste(fine: String): Boolean {
            val prova = SpannableString("sito.${fine.lowercase()}")
            Linkify.addLinks(prova, Linkify.WEB_URLS)
            return prova.getSpans(0, prova.length, URLSpan::class.java).any { prova.getSpanEnd(it) == prova.length }
        }

        /** Con le regole dei browser: quelle vecchie di `java.net.IDN` non conoscono la «ß», e «faceßook» resterebbe una sigla senza avviso. */
        private fun nelleSueLettere(host: String): String {
            val esito = IDNA.Info()
            val letto = IDNA.getUTS46Instance(IDNA.NONTRANSITIONAL_TO_UNICODE).nameToUnicode(host, StringBuilder(), esito)
            return if (esito.hasErrors()) host else "$letto"
        }

        private fun comprato(url: HttpUrl): String = runCatching { url.topPrivateDomain() }.getOrNull() ?: url.host

        /**
         * Le stesse due regole del PC (`src/shared/linkSospetto.js` e `safebrowse/signals.js`): un pezzo che mescola le lettere
         * latine con un alfabeto che gli somiglia, e un nome che a occhio è quello di un marchio conosciuto.
         */
        private fun imita(host: String): Boolean {
            val pezzi = host.lowercase().split('.')
            val finale = pezzi.last()
            val latino = finale.all { it in 'a'..'z' } && finale !in PAESI_CON_ALTRE_LETTERE
            return pezzi.any { p ->
                val straniera = p.any { it in '\u0370'..'\u058f' }
                straniera && (p.any { it in 'a'..'z' } || latino && p.all { it.code < 0x80 || it in SEMBRANO }) ||
                    p.replace("-", "") !in MARCHI && ossatura(p).let { o -> OSSATURE.any { somiglia(o, it) } }
            }
        }

        private val OSSATURE by lazy { MARCHI.mapTo(mutableSetOf(), ::ossatura) }

        /** Una lettera straniera che nessun elenco conosce può stare per qualunque altra. Quante, è la regola del PC: in un nome corto nessuna. */
        private fun somiglia(ossatura: String, marchio: String): Boolean {
            if (ossatura.length != marchio.length) return false
            fun ignota(c: Char) = c.code >= 0x80 && c != ASTICELLA
            if (ossatura.count(::ignota) > (if (marchio.length >= 8) 2 else if (marchio.length >= 5) 1 else 0)) return false
            return ossatura.indices.all { i -> ossatura[i].let { it == marchio[i] || ignota(it) || it == ASTICELLA && marchio[i] in "il" } }
        }

        /** Senza trattini, senza i segni sopra e sotto le lettere, e ogni lettera diventata quella a cui somiglia. */
        private fun ossatura(testo: String) = Normalizer.normalize(testo.replace("-", ""), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")
            .map { SEMBRANO[it] ?: LATINE[it] ?: it }.joinToString("").replace("rn", "m").replace("vv", "w")
    }
}
