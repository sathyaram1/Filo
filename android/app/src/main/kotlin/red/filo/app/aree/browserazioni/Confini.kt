package red.filo.app.aree.browserazioni

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import red.filo.app.comune.normalizza

/** Il sito di un indirizzo: «prenota.trattoria.it» e «trattoria.it» sono lo stesso. Vuoto se non è una pagina del web. */
internal fun sitoDi(indirizzo: String): String = indirizzo.toHttpUrlOrNull()?.let { it.topPrivateDomain() ?: it.host }.orEmpty()

/**
 * Dove un compito può andare senza chiedere, e da dove vengono le parole che scrive. Lo tiene il codice, perché deve reggere
 * anche quando una pagina ha ingannato il modello (`filo_design.txt` § CHI DECIDE, la sicurezza).
 */
internal class Confini {
    private val permessi = mutableSetOf<String>()

    /** Le parole dell'utente: ciò che ha detto lui può andare dove serve. */
    private var sue = " "
    private val lette = linkedMapOf<String, StringBuilder>()

    fun haDetto(parole: String) { sue += normalizza(parole) + " " }
    fun permetti(indirizzo: String) { sitoDi(indirizzo).takeIf { it.isNotEmpty() }?.let { permessi += it } }
    fun dentro(indirizzo: String) = sitoDi(indirizzo).let { it.isEmpty() || it in permessi }
    fun haLetto(da: String, testo: String) { lette.getOrPut(da) { StringBuilder(" ") }.append(normalizza(testo)).append(' ') }

    /**
     * Un indirizzo scelto dal modello si apre senza chiedere se l'ha nominato l'utente. Se ne ha detto solo il nome vale la
     * pagina iniziale: il resto dell'indirizzo può portare via qualcosa.
     */
    fun nominato(indirizzo: String): Boolean {
        val url = indirizzo.toHttpUrlOrNull() ?: return false
        if (sue.ha(indirizzo.substringAfter("://").trimEnd('/'))) return true
        if (url.encodedPath != "/" || url.query != null || url.fragment != null || url.username.isNotEmpty()) return false
        val sito = sitoDi(indirizzo)
        val nome = normalizza(sito.substringBefore('.')).replace(" ", "")
        return sue.ha(sito) || nome.length > 2 && sue.ha(nome) || nome.length > 4 && nome in sue.replace(" ", "")
    }

    /** Da dove Filo l'ha letto, se non è né di questo sito né dell'utente. */
    fun portato(testo: String, qui: String): String? {
        val intero = normalizza(testo)
        if (intero.length < CORTA || intero.split(' ').all { sue.ha(it) }) return null
        val codici = testo.split(FRA_LE_PAROLE).filter { p -> p.length > CORTA && p.any { it.isDigit() || it == '@' } && !sue.ha(p) }
        val pezzi = listOf(intero) + codici
        if (lette[qui]?.let { l -> pezzi.all { l.ha(it) } } == true) return null
        return lette.entries.firstOrNull { (da, l) -> da != qui && pezzi.any { l.ha(it) } }?.key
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
