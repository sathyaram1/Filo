package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/** Chi ha qualcosa da dire nella riga sopra le quattro app. Senza niente da dire dà una lista vuota. */
interface FonteDiProposte {
    val proposte: Flow<List<Proposta>>
}

/** Una cosa sola, detta in una riga. Un testo scritto da altri può farla nascere, mai eseguirla: parte solo col tocco. */
data class Proposta(
    /** La stessa proposta ha sempre la stessa chiave: è così che una mandata via non torna. */
    val chiave: String,
    /** Per contare i rifiuti (`RigaScelta`): dopo due dello stesso tipo Filo smette. Breve e fisso, mai con dentro dati dell'utente. */
    val tipo: String,
    val testo: String,
    /** Perché la vedi: lo dice la pressione lunga. */
    val perche: String,
    val ordine: Ordine,
    val scade: Long? = null,
    /** Per un passo del primo avvio: quale. */
    val passo: Passo? = null,
    /** Il pezzo di [testo] che pesa di più, com'è scritto lì. */
    val evidenza: String? = null,
    /** Il menu della pressione lunga, per chi ne ha uno suo. Senza, c'è [perche] con «Non dirmelo più». */
    val menu: Menu? = null,
    /** Cosa fare quando è mandata via, per chi i rifiuti li tiene da sé: allora non si conta e [tipo] non si spegne. */
    val alVia: (suspend () -> Unit)? = null,
    /** Se parla di ciò che sta nella barra: si vede anche mentre si scrive. */
    val nellaBarra: Boolean = false,
    val alTocco: suspend () -> Unit,
) {
    /** I passi del primo avvio, nell'ordine in cui la riga li propone. */
    enum class Passo { CHIAVE, USO_DELLE_APP, NOTIFICHE, CASA }

    /** Chi passa prima nella riga (punto 6.7 della pagina di disegno). [ADESSO]: la risposta a un gesto che si sta facendo. */
    enum class Ordine { ADESSO, FILO_NON_RISPONDE, SCADE, PER_TE, AGGIORNAMENTO, PRIMO_AVVIO }
}

/**
 * In che ordine le vuole la riga: le scadute fuori, e a parità di posto prima quella che scade prima. Con qualcosa nella
 * barra si vede solo la riga che ne parla: dietro a un'altra non comparirebbe nessuna delle due.
 */
fun List<Proposta>.perLaRiga(adesso: Long): List<Proposta> =
    filter { it.scade == null || it.scade > adesso }
        .sortedWith(compareBy({ it.ordine }, { !it.nellaBarra }, { it.scade ?: Long.MAX_VALUE }, { it.passo?.ordinal ?: Int.MAX_VALUE }))
