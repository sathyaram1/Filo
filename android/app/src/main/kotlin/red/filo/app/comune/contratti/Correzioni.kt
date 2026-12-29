package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/**
 * Le correzioni dell'utente sulle notifiche, per chi le rilegge di notte. Cosa può uscire dal telefono lo decide chi le porta,
 * con le stesse regole con cui giudica: chi le chiede le manda fuori così come arrivano. Ciò che se ne ricava sta in
 * `archivio.riflessione().preferenze()`, e lo usa chi giudica; dove la correzione dell'utente dice altro, vince quella.
 */
interface CorrezioniDelleNotifiche {
    /** Falso: niente si legge, niente esce e le preferenze non agiscono. */
    val acceso: Flow<Boolean>

    /** Solo a filtro acceso, dalla più vecchia. Mai banche, salute, codici, né un'app o una persona esclusa. */
    suspend fun daRileggere(): List<Correzione>
}

/**
 * [chiave]: la stessa a ogni lettura e diversa se l'utente cambia idea, così non si rilegge due volte. [dove]: chi o cosa si è
 * corretto, com'è in vista: «Genitori 3B su Chat». [suona]: ciò che voleva l'utente.
 */
data class Correzione(val chiave: String, val dove: String, val testo: String, val suona: Boolean)
