package red.filo.app.aree.browser

import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.VoceDiMenu

/** Ciò che si legge nella riga sopra la barra, una cosa per volta. [chi]: la stessa cosa detta di nuovo prende il posto di prima. */
class Avviso(
    val chi: String,
    val ordine: Ordine,
    val testo: String,
    /** Di chi si parla, sopra il testo di una domanda. */
    val di: String? = null,
    /** Con le risposte è una domanda. */
    val risposte: List<VoceDiMenu> = emptyList(),
    val quanto: Float? = null,
    val menu: Menu? = null,
    /** Mandata via col dito: su una domanda vale «No» per quella volta. */
    val alVia: () -> Unit = {},
    val alTocco: (() -> Unit)? = null,
) {
    enum class Ordine { DOMANDA, AVVISO, SCARICO }
}

/** Perché una pagina non si vede, e come lo si dice. */
sealed interface Errore {
    data class NonEsiste(val indirizzo: String) : Errore

    /** [testo]: ciò che c'era scritto quando la pagina è stata vista, e [quando]. */
    data class SenzaRete(val testo: String? = null, val quando: Long? = null) : Errore
    data object NonRisponde : Errore

    /** [truffa]: segnalato come pericoloso; se no è il certificato che non garantisce chi è. */
    data class NonSicuro(val indirizzo: String, val truffa: Boolean) : Errore

    /** [ancora]: è successo due volte di fila, e Filo non la riapre da sé. */
    data class SiERotta(val ancora: Boolean) : Errore
}

fun Errore.frase(): String = when (this) {
    is Errore.NonEsiste -> "Non trovo ${sitoDi(indirizzo)}. Forse è scritto male"
    is Errore.SenzaRete -> "Non c'è rete. Riprovo appena torna"
    Errore.NonRisponde -> "Il sito non risponde"
    is Errore.NonSicuro ->
        if (truffa) "Questo sito è segnalato come truffa. Non scrivere password"
        else "Non posso garantire che questo sia davvero ${sitoDi(indirizzo)}. Non scrivere password"
    is Errore.SiERotta -> "Questa pagina si è fermata"
}
