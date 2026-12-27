package red.filo.app.comune.contratti

/** Una cosa messa accanto a una domanda. Gli indirizzi sono `content://` o `file://`: il contenuto si legge quando serve. */
sealed interface Allegato {
    data class Testo(val testo: String) : Allegato
    data class Link(val indirizzo: String, val titolo: String? = null) : Allegato
    data class Immagine(val indirizzo: String, val tipo: String) : Allegato
    data class File(val indirizzo: String, val nome: String, val tipo: String, val dimensione: Long? = null) : Allegato
}

/** Il nome con cui si mostra a chi l'ha allegato. */
val Allegato.nomeBreve: String
    get() = when (this) {
        is Allegato.Testo -> testo.trim()
        is Allegato.Link -> titolo?.takeIf { it.isNotBlank() } ?: indirizzo
        is Allegato.Immagine -> "Immagine"
        is Allegato.File -> nome
    }

/**
 * Ciò che si può trascinare: [nome] lo segue mentre si muove, [allegato] è cosa diventa lasciato sulla barra. [origine] dice
 * chi è a un bersaglio diverso dalla barra, come l'app che si scambia di posto con un'altra.
 */
data class CosaTrascinabile(val nome: String, val allegato: Allegato, val origine: Any? = null)
