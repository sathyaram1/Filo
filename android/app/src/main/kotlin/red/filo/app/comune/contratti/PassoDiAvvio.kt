package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/**
 * Ciò che la riga propone la prima volta che si apre Filo, uno per volta nell'ordine di [Quale]. Lo porta la voce della
 * pagina di Filo che fa la stessa cosa; quando mostrarlo, e che un no basta, lo decide l'area del primo avvio.
 */
class PassoDiAvvio(
    val quale: Quale,
    /** Cambia mentre il passo va avanti: la proposta, poi cosa toccare nella pagina di Android. */
    val testo: Flow<String>,
    /** Letto dal telefono, mai ricordato: chi l'ha già fatto altrove non se lo sente proporre. */
    val fatto: Flow<Boolean>,
    /** Si legge per qualche secondo quando riesce: «Fatto: ora vedo quali app usi». */
    val conferma: String,
    val alTocco: suspend () -> Unit,
) {
    /** I nomi restano scritti fra le scelte dell'utente: non si cambiano. */
    enum class Quale { CHIAVE, USO_DELLE_APP, NOTIFICHE, CASA }
}
