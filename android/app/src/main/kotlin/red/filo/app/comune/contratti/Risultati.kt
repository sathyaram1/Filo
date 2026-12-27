package red.filo.app.comune.contratti

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import kotlinx.coroutines.flow.StateFlow
import red.filo.app.comune.Bozza

/**
 * Ciò che compare sopra la barra mentre si scrive. Lo porta la ricerca e lo mostra chi ha una barra, che le passa Invio e il
 * fuoco: `Barra(bozza, risultati::invio, alFuoco = risultati::fuoco)`. L'esempio intero è `finti/CasaFinta`.
 */
interface Risultati {
    /** Quando è vero, [Righe] prende il posto di ciò che di solito sta sopra la barra. */
    val aperti: StateFlow<Boolean>

    /** Attaccate alla barra: il migliore più in basso, «Chiedi a Filo» sempre in fondo. */
    @Composable
    fun Righe(modifier: Modifier)

    /** Fa la riga accesa per il testo che c'è adesso nella barra. */
    fun invio()

    fun fuoco(dentro: Boolean)

    /** Cresce quando la barra deve lasciare la tastiera. Chi toglie [Righe] appena la barra è vuota la guarda lui. */
    val chiuse: StateFlow<Int>

    /** Si va altrove con una frase a metà: la barra torna vuota, e la frase si ritrova fra le [Righe]. Si chiama con `Servizi.mettiDaParte`. */
    fun mettiDaParte()
}

/** Chi manda a Filo ciò che si è scritto: lo porta un'area sola. */
interface Domande {
    /** La frase intera coi suoi allegati, già tolta dalla barra: da qui in poi non si deve perdere, nemmeno senza rete. */
    suspend fun manda(contenuto: Bozza.Contenuto)

    /** La pressione lunga su «Chiedi a Filo»: quale modello risponde, con costo e tempo. */
    val menu: Menu? get() = null
}
