package red.filo.app.aree.qr

import java.net.IDN
import java.net.URLDecoder
import java.text.Normalizer
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/**
 * Un indirizzo web letto da un codice, e ciò che se ne può dire guardandolo soltanto. Ciò che si mostra è ciò che si apre:
 * [url] è già nella forma che usa il browser. Che un sito sia buono non si dice mai, perché da qui non si sa.
 */
internal class Indirizzo private constructor(val url: HttpUrl) {
    /** Come si legge, lettere straniere comprese. */
    val host: String = url.host.let { if ("xn--" in it) runCatching { IDN.toUnicode(it) }.getOrDefault(it) else it }.removePrefix("www.")

    /** La parte che qualcuno ha dovuto comprare: di «poste.it.verifica.com» è «verifica.com». */
    val dominio: String = if (soloNumeri) host else {
        val pezzi = (runCatching { url.topPrivateDomain() }.getOrNull() ?: url.host.split('.').takeLast(2).joinToString(".")).split('.').size
        host.split('.').takeLast(pezzi).joinToString(".")
    }

    private val soloNumeri: Boolean get() = ':' in url.host || url.host.substringAfterLast('.').let { it.all(Char::isDigit) || it.startsWith("0x") }

    /** Un apparecchio di casa: il modem, la stampante. Lì i numeri e l'assenza di protezione sono normali. */
    private val inCasa: Boolean get() = url.host.endsWith(".local") || Regex("""^(10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.""").containsMatchIn(url.host)

    /** Dal più grave. Il primo si legge nella riga, gli altri in testa al menu. */
    val avvisi: List<Avviso> = buildList {
        val nome = primaDellaChiocciola()
        if (imita(host)) add(Avviso.LETTERE)
        if (nome != null) add(Avviso.CHIOCCIOLA)
        if (installa()) add(Avviso.INSTALLA)
        if (soloNumeri && !inCasa) add(Avviso.NUMERI)
        if (accorciato(url.host)) add(Avviso.ACCORCIATO)
        if (!url.isHttps && !inCasa) add(Avviso.NON_PROTETTO)
    }

    enum class Avviso { LETTERE, CHIOCCIOLA, INSTALLA, NUMERI, ACCORCIATO, NON_PROTETTO }

    /** L'host come sta nella riga: il pezzo che si taglia, se serve, è quello davanti, mai il dominio. */
    val inRiga: String = if (host.length <= LUNGO) host else "…" + (host.removeSuffix(dominio).takeLast((LUNGO - dominio.length).coerceAtLeast(0)) + dominio)

    val frase: String = when (avvisi.firstOrNull()) {
        null -> "Apri $inRiga"
        Avviso.LETTERE -> "Attenzione: $inRiga usa lettere che ne imitano altre"
        Avviso.CHIOCCIOLA -> "Attenzione: sembra ${primaDellaChiocciola()!!.pulito().taglia(LUNGO)} ma porta a $inRiga"
        Avviso.INSTALLA -> "Attenzione: $inRiga vuole installare un'app"
        Avviso.NUMERI -> "Attenzione: $inRiga è un indirizzo di soli numeri, non si vede di chi è"
        Avviso.ACCORCIATO -> "Apri $inRiga · indirizzo accorciato, non si vede dove porta"
        Avviso.NON_PROTETTO -> "Apri $inRiga · non è protetto: altri possono leggere ciò che scrivi lì"
    }

    /** In testa al menu: l'indirizzo intero, com'è davvero scritto, e gli avvisi che nella riga non stavano. */
    val perIntero: String get() = (listOf("$url") + avvisi.drop(1).map { it.spiegato } + listOfNotNull(avvisi.firstOrNull()?.spiegato)).distinct().joinToString("\n")

    private val Avviso.spiegato get() = when (this) {
        Avviso.LETTERE -> if ("xn--" in url.host) "Il nome vero è ${url.host}: alcune lettere sembrano altre." else "Alcuni segni nel nome sembrano lettere e non lo sono."
        Avviso.CHIOCCIOLA -> "Ciò che sta prima della @ non è il sito: conta solo $dominio."
        Avviso.INSTALLA -> "Se lo apri scarica un'app da fuori del negozio."
        Avviso.NUMERI -> "Un sito che si fa riconoscere ha un nome."
        Avviso.ACCORCIATO -> "Un indirizzo accorciato porta altrove, e dove si sa solo aprendolo."
        Avviso.NON_PROTETTO -> "Senza https una password scritta lì si può leggere lungo la strada."
    }

    /** `https://www.paypal.com@altro.net` si legge come il primo e apre il secondo. */
    private fun primaDellaChiocciola(): String? = listOf(url.username, url.password).firstOrNull { it.isNotBlank() }

    private fun installa(): Boolean {
        fun String.programma() = ESTENSIONI.any { trimEnd('.', ' ').lowercase().endsWith(".$it") }
        return url.pathSegments.any { it.programma() } || (0 until url.querySize).any { url.queryParameterValue(it)?.programma() == true }
    }

    companion object {
        private const val LUNGO = 60
        private val ESTENSIONI = listOf("apk", "apks", "apkm", "xapk", "aab")
        private val NUDO = Regex("""^(www\.\S+|[a-z0-9-]+(\.[a-z0-9-]+)*\.(it|com|org|net|eu)([/?#]\S*)?)$""", RegexOption.IGNORE_CASE)

        /** Nullo se [testo] non è un indirizzo web. Uno scritto senza `https://` si apre protetto. */
        fun leggi(testo: String): Indirizzo? {
            val pulito = testo.trim()
            if (pulito.any { it.isWhitespace() }) return null
            val intero = if (Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(pulito)) pulito else if (NUDO.matches(pulito)) "https://$pulito" else return null
            return intero.toHttpUrlOrNull()?.let(::Indirizzo)
        }

        fun accorciato(host: String) = host.removePrefix("www.") in ACCORCIATORI

        /**
         * Le stesse due regole del PC (`src/shared/linkSospetto.js` e `safebrowse/signals.js`): un pezzo che mescola le lettere
         * latine con un alfabeto che gli somiglia, e un nome che a occhio è quello di un marchio conosciuto.
         */
        fun imita(host: String): Boolean {
            val pezzi = host.lowercase().split('.')
            val finale = pezzi.last()
            val latino = finale.all { it in 'a'..'z' } && finale !in PAESI_CON_ALTRE_LETTERE
            return pezzi.any { p ->
                val straniera = p.any { it in '\u0370'..'\u058f' }
                straniera && (p.any { it in 'a'..'z' } || latino && p.all { it.code < 0x80 || it in SEMBRANO }) ||
                    p !in MARCHI && ossatura(p) in OSSATURE
            }
        }

        private val OSSATURE by lazy { MARCHI.mapTo(mutableSetOf(), ::ossatura) }

        private fun ossatura(testo: String) = Normalizer.normalize(testo.replace("-", ""), Normalizer.Form.NFC).replace("rn", "m").replace("vv", "w")
            .map { SEMBRANO[it] ?: it }.joinToString("")
    }
}

/** Per leggere un nome dentro un indirizzo; ciò che non si decodifica resta com'è. */
internal fun String.senzaPercento(): String = runCatching { URLDecoder.decode(replace("+", "%2B"), "UTF-8") }.getOrDefault(this)
