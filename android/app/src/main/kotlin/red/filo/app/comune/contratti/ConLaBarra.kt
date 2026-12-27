package red.filo.app.comune.contratti

import androidx.compose.runtime.Composable
import red.filo.app.comune.Bozza

/**
 * Ciò che sta sopra la barra mentre si scrive: lo porta un'area sola, la ricerca. Le lettere le legge da `servizi.bozza`; a
 * barra vuota mostra per prima la frase lasciata a metà (`Bozza.lasciate`), poi le ultime cose usate e «Tutte le app».
 */
interface Risultati {
    /** Riempie lo spazio fra la cima e la barra: il migliore sta in fondo, vicino al pollice. */
    @Composable
    fun Contenuto()

    /** Invio: fa la riga accesa. Falso se la riga accesa è «Chiedi a Filo», e allora la domanda la manda chi ha la barra. */
    fun invio(): Boolean
}

/** Chi riceve una domanda mandata dalla barra: lo porta un'area sola. Non lancia: ciò che non va lo dice sotto la frase, nel filo. */
fun interface RiceveDomande {
    suspend fun manda(domanda: Bozza.Contenuto)
}
