package red.filo.app.aree.browserazioni

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.senzaAccenti

/** Il sito di un indirizzo: «prenota.trattoria.it» e «trattoria.it» sono lo stesso. Vuoto se non è una pagina del web. */
internal fun sitoDi(indirizzo: String): String = indirizzo.toHttpUrlOrNull()?.let { it.topPrivateDomain() ?: it.host }.orEmpty()

/**
 * Dove un compito può andare senza chiedere, e da dove vengono le parole che scrive. Lo tiene il codice, perché deve reggere
 * anche quando una pagina ha ingannato il modello (`filo_design.txt` § CHI DECIDE, la sicurezza).
 */
internal class Confini {
    private val permessi = mutableSetOf<String>()

    /** Quelle dell'utente, com'erano: ciò che ha detto lui può andare dove serve. */
    private var sue = ""
    private val lette = linkedMapOf<String, StringBuilder>()

    fun haDetto(parole: String) { sue += "\n" + piatto(parole) }
    fun permetti(indirizzo: String) { sitoDi(indirizzo).takeIf { it.isNotEmpty() }?.let { permessi += it } }
    fun dentro(indirizzo: String) = sitoDi(indirizzo).let { it.isEmpty() || it in permessi }
    fun haLetto(da: String, testo: String) { lette.getOrPut(da) { StringBuilder() }.append('\n').append(piatto(testo)) }

    /**
     * Un indirizzo scelto dal modello si apre senza chiedere se l'ha nominato l'utente. Se ne ha detto solo il nome vale la
     * pagina iniziale: il resto dell'indirizzo può portare via qualcosa.
     */
    fun nominato(indirizzo: String): Boolean {
        val url = indirizzo.toHttpUrlOrNull() ?: return false
        val sito = sitoDi(indirizzo)
        val nuda = url.encodedPath == "/" && url.query == null && url.fragment == null && url.username.isEmpty()
        if (piatto(indirizzo).trimEnd('/').removePrefix("https://").removePrefix("http://") in sue && url.query == null) return true
        return nuda && (sito in sue || sito.substringBefore('.').let { it.length > 2 && it in sue.replace(" ", "") })
    }

    /** Da dove Filo l'ha letto, se non è né di questo sito né dell'utente. */
    fun portato(testo: String, qui: String): String? {
        val parola = piatto(testo).trim()
        if (parola.length < CORTA || parola in sue) return null
        val pezzi = parola.split(Regex("[^\\p{L}\\p{N}@.-]+")).filter { it.length >= CODICE && it.any(Char::isDigit) && it !in sue } + parola
        if (lette[qui]?.let { l -> pezzi.all { it in l } } == true) return null
        return lette.entries.firstOrNull { (da, l) -> da != qui && pezzi.any { it in l } }?.key
    }

    private fun piatto(testo: String) = testo.lowercase().senzaAccenti().replace(Regex("\\s+"), " ")

    companion object {
        /** Ciò che Filo sapeva prima di cominciare: una pagina di prima, una notifica, un allegato. */
        const val PRIMA = "ciò che ho letto prima"

        /** «Sì», «21», una taglia: stanno in ogni pagina, e chiedere per ognuna non direbbe niente. */
        private const val CORTA = 4

        /** Un codice dentro una frase: conta anche se il resto della frase è nuovo. */
        private const val CODICE = 5
    }
}
