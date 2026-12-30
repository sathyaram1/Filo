package red.filo.app.aree.browserazioni

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.normalizza

/** Il sito di un indirizzo: «prenota.trattoria.it» e «trattoria.it» sono lo stesso. Vuoto se non è una pagina del web. */
internal fun sitoDi(indirizzo: String): String = indirizzo.toHttpUrlOrNull()?.let { it.topPrivateDomain() ?: it.host }.orEmpty()

/** Ciò che un indirizzo si porta dietro, e da dove Filo l'aveva letto. */
internal data class Portato(val cosa: String, val da: String)

/**
 * Dove un compito può andare senza chiedere, e da dove vengono le parole che scrive. Lo tiene il codice, perché deve reggere
 * anche quando una pagina ha ingannato il modello (`filo_design.txt` § CHI DECIDE, la sicurezza).
 */
internal class Confini {
    private val permessi = mutableSetOf<String>()

    /** Come le ha scritte l'utente: gli indirizzi si cercano qui. */
    private var scritte = ""

    /** Le parole dell'utente: ciò che ha detto lui può andare dove serve. */
    private var sue = " "
    private val lette = linkedMapOf<String, StringBuilder>()

    fun haDetto(parole: String) { scritte += parole + "\n"; haCapito(parole) }

    /** Il compito come l'ha riscritto il modello: può andare dove serve, ma un indirizzo che c'è solo qui l'ha scelto lui. */
    fun haCapito(compito: String) { sue += normalizza(compito) + " " }
    fun permetti(indirizzo: String) { sitoDi(indirizzo).takeIf { it.isNotEmpty() }?.let { permessi += it } }
    fun dentro(indirizzo: String) = sitoDi(indirizzo).let { it.isEmpty() || it in permessi }
    fun haLetto(da: String, testo: String) { lette.getOrPut(da) { StringBuilder(" ") }.append(normalizza(testo)).append(' ') }

    /**
     * Si apre senza chiedere solo ciò che l'utente ha scritto per intero: un nome qualunque chi attacca se lo compra. Se ha
     * scritto solo il sito vale la pagina iniziale: il resto dell'indirizzo può portare via qualcosa.
     */
    fun nominato(indirizzo: String): Boolean {
        val url = indirizzo.toHttpUrlOrNull() ?: return false
        if (url.username.isNotEmpty() || url.password.isNotEmpty()) return false
        if (scritto(indirizzo.substringAfter("://").trimEnd('/'))) return true
        return url.encodedPath == "/" && url.query == null && url.fragment == null && scritto(url.nome())
    }

    /** L'utente ha scritto quel sito: dove il sito porta da sé, la pagina è già aperta e conta solo questo. */
    fun sitoNominato(indirizzo: String): Boolean = scritto(sitoDi(indirizzo)) || indirizzo.toHttpUrlOrNull()?.let { scritto(it.nome()) } == true

    private fun HttpUrl.nome() = host.removePrefix("www.") + if (port == HttpUrl.defaultPort(scheme)) "" else ":$port"

    /** Per intero: «tavolo.com» non sta in «iltavolo.com», in «tavolo.com.br» né in «info@tavolo.com». */
    private fun scritto(indirizzo: String) = indirizzo.isNotEmpty() &&
        Regex("(?<![\\p{L}\\p{N}.@_-])(?:www\\.)?${Regex.escape(indirizzo)}(?![\\p{L}\\p{N}@_-]|[.:][\\p{L}\\p{N}])", RegexOption.IGNORE_CASE).containsMatchIn(scritte)

    /** Da dove Filo l'ha letto, se non è né di questo sito né dell'utente. */
    fun portato(testo: String, qui: String): String? {
        val intero = normalizza(testo)
        if (intero.length < CORTA || intero.split(' ').all { sue.ha(it) }) return null
        val codici = testo.split(FRA_LE_PAROLE).filter { p -> p.length > CORTA && p.any { it.isDigit() || it == '@' } && !sue.ha(p) }
        val pezzi = listOf(intero) + codici
        if (lette[qui]?.let { l -> pezzi.all { l.ha(it) } } == true) return null
        return lette.entries.firstOrNull { (da, l) -> da != qui && pezzi.any { l.ha(it) } }?.key
    }

    /** Come [portato], per ogni pezzo di un indirizzo: aprirlo è già mandarlo. */
    fun portati(indirizzo: String): List<Portato> {
        val url = indirizzo.toHttpUrlOrNull() ?: return emptyList()
        val qui = sitoDi(indirizzo)
        val valori = url.queryParameterNames.flatMap { url.queryParameterValues(it) }.filterNotNull() + listOfNotNull(url.fragment, url.username, url.password)
        // Una parola sola fra questi è quasi sempre il nome di una pagina, come «orari», e sta scritta in ogni sito.
        val nomi = (url.host.removeSuffix(qui).split('.') + url.pathSegments + url.queryParameterNames).filter { n -> n.any { it.isDigit() || it == '@' } || ' ' in normalizza(n) }
        return (valori + nomi).mapNotNull { cosa -> portato(cosa, qui)?.let { Portato(cosa, it) } }.distinct()
    }

    private fun CharSequence.ha(parole: String) = contains(" ${normalizza(parole)} ")

    companion object {
        /** Ciò che Filo sapeva prima di cominciare: una pagina di prima, una notifica, un allegato. */
        const val PRIMA = "ciò che avevo letto prima"

        /** «Sì», «21», una taglia: stanno in ogni pagina, e chiedere per ognuna non direbbe niente. */
        private const val CORTA = 4

        /** Un codice o una mail dentro una frase nuova restano interi. */
        private val FRA_LE_PAROLE = Regex("[^\\p{L}\\p{N}@._-]+")
    }
}
