package red.filo.app.comune.contratti

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.painter.Painter
import kotlinx.coroutines.flow.StateFlow

/**
 * Chi trova cose troppo numerose per la tabella della ricerca, come ventimila foto: le tiene da sé, e risponde a ogni lettera
 * insieme alla tabella. Lo porta un'area sola; le sue righe le mostra chi porta i [Risultati], con gli stessi gesti delle altre.
 */
interface Trovatore {
    /** La `fonte` delle sue voci: è da lì che si riconoscono, e che le scelte dell'utente dicono di chi sono. */
    val nome: String

    /** Cresce quando le righe già mostrate non valgono più anche se la frase è la stessa: un permesso dato, un file sparito. */
    val cambi: StateFlow<Int>

    /** Subito, da ciò che è già in memoria: si chiama a ogni lettera. */
    fun cerca(testo: String): Trovate

    /** Falso se non si apre: a dire perché ci ha già pensato lui. */
    fun apri(voce: VoceDiRicerca): Boolean

    fun menu(voce: VoceDiRicerca): Menu

    /** Ciò che la voce diventa lasciata sulla barra. */
    fun argomento(voce: VoceDiRicerca): Allegato

    @Composable
    fun icona(voce: VoceDiRicerca): Painter
}

/**
 * [voci]: dalla migliore. [seNeParla]: la frase cerca proprio queste, e allora stanno in alto; se no in fondo, dopo app e
 * persone. [accesa]: quella che fa Invio, se ce n'è una sola chiaramente giusta. [sotto] sono le righe più vicine alla barra,
 * [sopra] quelle dopo le voci.
 */
class Trovate(
    val voci: List<VoceDiRicerca> = emptyList(),
    val seNeParla: Boolean = false,
    val accesa: VoceDiRicerca? = null,
    val sotto: List<RigaInPiu> = emptyList(),
    val sopra: List<RigaInPiu> = emptyList(),
)

/** Una riga che non è un risultato. Senza [alTocco] informa e basta, in piccolo. */
class RigaInPiu(
    val testo: String,
    val dettaglio: String? = null,
    val menu: Menu? = null,
    /** Si vede solo quando non c'è nient'altro. */
    val seNonCEAltro: Boolean = false,
    val icona: (@Composable () -> Painter)? = null,
    val alVia: (() -> Unit)? = null,
    /** Può chiedere un permesso: finché non torna, la frase nella barra resta. */
    val alTocco: (suspend () -> Unit)? = null,
)

/** Una riga che fa qualcosa con ciò che si sta scrivendo: «Vai a affitti.it», «Cerca sul web». La porta una [FonteDiRicerca]. */
class Mossa(val riga: RigaInPiu, val accesa: Accesa = Accesa.MAI) {
    /** Se è lei che fa Invio. */
    enum class Accesa { SEMPRE, SE_NIENT_ALTRO, MAI }
}
