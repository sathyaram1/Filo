package red.filo.app.aree.browser

import java.net.URLEncoder
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.PAROLE_DI_DOMANDA
import red.filo.app.comune.diCasa
import red.filo.app.comune.normalizza

// Cosa vuol dire ciò che si scrive nella barra, e come si legge un indirizzo. Le regole sono quelle di src/shared/urlNav.js.

private val SCHEMA_WEB = Regex("^https?://", RegexOption.IGNORE_CASE)
private val OSPITE = Regex("^([\\p{L}\\p{N}.-]+|\\[[0-9a-fA-F:]+])(?::(\\d{1,5}))?$")
private val IP = Regex("^(\\d{1,3}\\.){3}\\d{1,3}$")
private val VIRGOLETTE = "\"'«»“”‘’<>".toCharArray()

/** L'indirizzo da aprire se [scritto] lo è, se no nullo. Un nome senza punto è un indirizzo solo se è di casa. */
fun indirizzoScritto(scritto: String): String? {
    val testo = scritto.trim().trim(*VIRGOLETTE).trim()
    if (testo.isEmpty() || testo.any { it.isWhitespace() }) return null
    if (SCHEMA_WEB.containsMatchIn(testo)) return testo.toHttpUrlOrNull()?.toString()
    val (nome, porta) = OSPITE.find(testo.split('/', '?', '#', limit = 2)[0])?.destructured ?: return null
    if (porta.isNotEmpty() && porta.toInt() !in 1..65535) return null
    // «3.50» e «v1.2» hanno un punto e non sono siti: l'ultimo pezzo di un sito è fatto di lettere.
    val conPunto = nome.contains('.') && ".." !in nome && nome.substringAfterLast('.').let { fine -> fine.length >= 2 && (fine.all { it.isLetter() } || fine.startsWith("xn--")) }
    val intero = conPunto || nome.startsWith("[") || IP.matches(nome)
    if (!intero && !diCasa(nome) && porta.isEmpty()) return null
    return "${if (diCasa(nome) || !intero) "http" else "https"}://$testo".toHttpUrlOrNull()?.toString()
}

fun cercaSulWeb(testo: String): String = "https://www.google.com/search?q=" + URLEncoder.encode(testo.trim(), "UTF-8").replace("+", "%20")

/**
 * Il sito com'è davvero. Un nome con lettere di altri alfabeti resta nella forma «xn--»: è l'unica in cui «аpple.com» con la
 * a russa non si legge come quello vero.
 */
fun sitoDi(indirizzo: String): String {
    val url = indirizzo.toHttpUrlOrNull() ?: return ""
    val porta = if (url.port == HttpUrl.defaultPort(url.scheme)) "" else ":${url.port}"
    return url.host.removePrefix("www.") + porta
}

fun ospiteDi(indirizzo: String): String = indirizzo.toHttpUrlOrNull()?.host?.removePrefix("www.").orEmpty()

/** Lo schema, il nome e la porta: ciò che per un sito è «sé stesso». */
fun origineDi(indirizzo: String): String = indirizzo.toHttpUrlOrNull()?.let { "${it.scheme}://${it.host}:${it.port}" }.orEmpty()

/** La stessa origine com'è scritta in `location.origin`: la porta solo se non è quella di sempre. */
internal fun origineNelSito(indirizzo: String): String =
    indirizzo.toHttpUrlOrNull()?.let { HttpUrl.Builder().scheme(it.scheme).host(it.host).port(it.port).build().toString().removeSuffix("/") }.orEmpty()

fun eWeb(indirizzo: String?): Boolean = indirizzo != null && SCHEMA_WEB.containsMatchIn(indirizzo) && indirizzo.toHttpUrlOrNull() != null

/** Da un sito che non c'è, le parole per cercarlo: «caldaie-rosi.it» diventa «caldaie rosi». */
fun paroleDelSito(indirizzo: String): String =
    ospiteDi(indirizzo).split('.').let { pezzi -> if (pezzi.size > 1) pezzi.dropLast(1) else pezzi }.joinToString(" ").replace('-', ' ').replace('_', ' ').trim()

/** Cominciano una domanda, o un ordine a Filo su ciò che si legge. */
private val DOMANDE = PAROLE_DI_DOMANDA + setOf(
    "riassumi","riassumimi", "spiega", "spiegami", "traduci", "traducimi", "dimmi", "confronta", "elenca", "elencami", "cita", "trovami",
)

/**
 * Se dentro una pagina la frase è una domanda su ciò che si legge, e non una ricerca. Lo decide il codice perché la riga
 * accesa cambia a ogni lettera e senza rete; se sbaglia, l'altra è a un tocco e la frase non si riscrive.
 */
fun sembraUnaDomanda(frase: String): Boolean {
    val parole = normalizza(frase).split(' ')
    return '?' in frase || (parole.size > 1 && (parole[0] in DOMANDE || parole[1] in DOMANDE && parole[0] in PREPOSIZIONI)) || parole[0] in DOMANDE && parole[0].length > 7
}

private val PREPOSIZIONI = setOf("a", "da", "di", "in", "con", "per", "e")
