package red.filo.app.comune.contratti

/** Una cosa messa accanto a una domanda. Gli indirizzi sono `content://` o `file://`: il contenuto si legge quando serve. */
sealed interface Allegato {
    data class Testo(val testo: String) : Allegato
    data class Link(val indirizzo: String, val titolo: String? = null) : Allegato
    data class Immagine(val indirizzo: String, val tipo: String) : Allegato
    data class File(val indirizzo: String, val nome: String, val tipo: String, val dimensione: Long? = null) : Allegato
}

/** Ciò che si può trascinare sulla barra: come si chiama mentre si muove, e cosa diventa quando la si lascia. */
data class CosaTrascinabile(val nome: String, val allegato: Allegato)
