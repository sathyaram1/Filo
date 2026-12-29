package red.filo.app.comune.contratti

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import kotlinx.coroutines.flow.StateFlow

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

    /** La barra sta dentro una schermata che risponde lei alle domande. Nullo: di nuovo quella della casa. */
    fun sta(luogo: LuogoDellaBarra?) {}
}

/** [chiedi]: ciò che si legge al posto di «Chiedi a Filo». [alChiedi] prende da sé ciò che sta nella barra, quando può mandarlo. */
class LuogoDellaBarra(val chiedi: String, val alChiedi: () -> Unit)
