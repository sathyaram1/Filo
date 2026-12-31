package red.filo.app.comune.lavoro

import red.filo.app.comune.nominaApp
import red.filo.app.comune.normalizza

/**
 * Da dove vengono le parole che un compito scrive. Lo tiene il codice, perché deve reggere anche quando un testo letto ha
 * ingannato il modello (`filo_design.txt` § CHI DECIDE, la sicurezza).
 */
internal open class Provenienza {
    /** Come le ha scritte l'utente. */
    protected var scritte = ""
        private set

    /** Le parole dell'utente: ciò che ha detto lui può andare dove serve. */
    private var sue = " "
    private val lette = linkedMapOf<String, StringBuilder>()

    fun haDetto(parole: String) { scritte += parole + "\n"; haCapito(parole) }

    /** Il compito come l'ha riscritto il modello: può andare dove serve, ma un nome che c'è solo qui l'ha scelto lui. */
    fun haCapito(compito: String) { sue += normalizza(compito) + " " }
    fun haLetto(da: String, testo: String) { lette.getOrPut(da) { StringBuilder(" ") }.append(normalizza(testo)).append(' ') }

    /** Da dove Filo l'ha letto, se non è né di questo posto né dell'utente. */
    fun portato(testo: String, qui: String): String? {
        val intero = normalizza(testo)
        if (intero.length < CORTA || delUtente(testo)) return null
        val codici = testo.split(FRA_LE_PAROLE).filter { p -> p.length > CORTA && p.any { it.isDigit() || it == '@' } && !sue.ha(p) }
        val pezzi = listOf(intero) + codici
        if (lette[qui]?.let { l -> pezzi.all { l.ha(it) } } == true) return null
        return lette.entries.firstOrNull { (da, l) -> da != qui && pezzi.any { l.ha(it) } }?.key
    }

    /** Un'app che ha nominato lui, con le sue parole. */
    fun nomina(app: String) = nominaApp(scritte, app)

    /** Ogni parola l'ha scritta l'utente. */
    fun delUtente(testo: String) = normalizza(testo).split(' ').all { sue.ha(it) }

    /** Si legge in quel posto, a parole intere. */
    fun siLeggeIn(da: String, testo: String) = lette[da]?.ha(testo) == true

    /** I posti letti finora, tranne [qui]. */
    fun altri(qui: String) = lette.keys.filter { it != qui }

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
