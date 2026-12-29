package red.filo.app.comune.contratti

/** Una cosa messa accanto a una domanda. Gli indirizzi sono `content://` o `file://`: il contenuto si legge quando serve. */
sealed interface Allegato {
    data class Testo(val testo: String) : Allegato
    data class Link(val indirizzo: String, val titolo: String? = null) : Allegato

    /**
     * [senzaPosizione]: diceva dov'era stata fatta, e adesso non lo dice più. [pezzi]: una schermata lunga il modello la
     * guarda in più foto, una sotto l'altra, o le parole sarebbero troppo piccole.
     */
    data class Immagine(val indirizzo: String, val tipo: String, val nome: String? = null, val senzaPosizione: Boolean = false, val pezzi: Int = 1) : Allegato

    /**
     * [da] e [a]: le pagine che si leggono, contate da 1, quando non sono tutte. [unaVolta]: il sì a mandarlo valeva per una
     * domanda sola. Con le domande dopo parte solo il nome, e finita la risposta la copia si cancella.
     */
    data class File(
        val indirizzo: String,
        val nome: String,
        val tipo: String,
        val dimensione: Long? = null,
        val pagine: Int? = null,
        val da: Int? = null,
        val a: Int? = null,
        val unaVolta: Boolean = false,
    ) : Allegato
}

/** Chi è: resta lo stesso mentre di un file si scoprono il nome, il tipo e le pagine. */
val Allegato.chi: String
    get() = when (this) {
        is Allegato.Testo -> testo
        is Allegato.Link -> indirizzo
        is Allegato.Immagine -> indirizzo
        is Allegato.File -> indirizzo
    }

/** Il nome con cui si mostra a chi l'ha allegato. Una foto è «Foto»: IMG_20261227_093211.jpg non dice niente a nessuno. */
val Allegato.nomeBreve: String
    get() = when (this) {
        is Allegato.Testo -> testo.trim().replace(SPAZI, " ")
        is Allegato.Link -> titolo?.takeIf { it.isNotBlank() } ?: sito(indirizzo)
        is Allegato.Immagine -> "Foto"
        is Allegato.File -> nome
    }

/** Quanto è lungo: si legge accanto al nome. */
val Allegato.quanto: String?
    get() = (this as? Allegato.File)?.pagine?.let { if (it == 1) "1 pagina" else "$it pagine" }

/** Le pagine che si leggono, se non sono tutte. */
val Allegato.intervallo: IntRange?
    get() = (this as? Allegato.File)?.pagine?.let { tutte -> ((da ?: 1)..(a ?: tutte)).takeIf { it != 1..tutte } }

fun IntRange.inFrase() = if (first == last) "Pagina $first" else "Da $first a $last"

private val SPAZI = Regex("\\s+")

private fun sito(indirizzo: String) =
    runCatching { java.net.URI(indirizzo).host }.getOrNull()?.removePrefix("www.")?.takeIf { it.isNotBlank() } ?: indirizzo

/**
 * Ciò che si può trascinare: [nome] lo segue mentre si muove, [allegato] è cosa diventa lasciato sulla barra. [origine] dice
 * chi è a un bersaglio diverso dalla barra, come l'app che si scambia di posto con un'altra.
 */
data class CosaTrascinabile(val nome: String, val allegato: Allegato, val origine: Any? = null)
