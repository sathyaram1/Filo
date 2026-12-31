package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.StateFlow

/** Le pagine web in cui Filo può agire da sé: le porta chi le mostra. Si chiama tutto dal filo principale di Android. */
interface PagineGuidate {
    /** Quella che l'utente ha davanti, o aveva prima di aprire il filo. In incognito non c'è: lì niente resta scritto. */
    fun davanti(): PaginaGuidata?

    /** Ne apre una e la mostra. Nullo se non è un indirizzo del web. */
    fun apri(indirizzo: String): PaginaGuidata?

    /** Riaperta se intanto si era richiusa. Nullo se l'utente l'ha tolta. */
    suspend fun ritrova(chiave: String): PaginaGuidata?

    /** La porta davanti all'utente. */
    fun mostra(chiave: String)
}

interface PaginaGuidata {
    val chiave: String
    val stato: StateFlow<Stato>

    /** [ferma]: il sito aspetta una risposta dell'utente, e finché non arriva la pagina non risponde. */
    data class Stato(val indirizzo: String, val titolo: String = "", val carica: Boolean = false, val errore: String? = null, val ferma: Boolean = false)

    /** Se il testo di questa pagina può andare al modello solo dopo un sì: banche, sanità, password, il livello scelto. */
    suspend fun chiedePrima(): Boolean

    /** Come può uscire dal telefono: senza password, codici e numeri di carta. Vale anche per titolo e indirizzo, insieme al testo. */
    fun daMandare(testo: String): String

    /** Il valore dello script, che è una scritta. Nullo se la pagina non risponde. Una promessa non si aspetta. */
    suspend fun corri(script: String): String?

    /** Solo a un indirizzo del web: gli altri non si aprono. */
    fun vai(indirizzo: String)

    /** → falso se prima di questa non c'è niente. */
    fun indietro(): Boolean

    /**
     * Da qui la guida Filo: resta viva anche dietro, e [alTocco] dice che l'utente ci ha messo le mani. Torna ciò che la
     * lascia andare.
     */
    fun prendi(alTocco: () -> Unit): () -> Unit

    /**
     * La riga sopra la barra, finché la pagina si vede: cosa sta facendo Filo, o cosa chiede. Mandare via una domanda vale
     * l'ultima delle risposte: è il no. Nullo: la toglie.
     */
    fun dici(cosa: SottoIlMessaggio?)
}
