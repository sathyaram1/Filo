package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/** La copia dei dati in un file, per chi la ricorda. La porta un'area sola. */
interface CopiaDeiDati {
    /** Quando è riuscita l'ultima. Nullo: mai. */
    val ultima: Flow<Long?>

    /** Apre la pagina che la salva. Non salva da sé. */
    fun apri()
}
