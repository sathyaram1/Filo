package red.filo.app.comune

import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import org.json.JSONObject
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta

/** [sicura]: può partire da sola. Se no è quasi chiara: si propone con un tocco, e solo quando manca la rete. */
class Intesa(val azione: Azione, val argomenti: JSONObject, val sicura: Boolean)

/** L'azione che parte senza passare dal modello: solo da una frase sicura, e scritta tutta dall'utente. Con un allegato passa oltre. */
suspend fun senzaModello(frase: String, allegati: List<Allegato>, capisci: suspend (String) -> Intesa?): Intesa? =
    if (allegati.isEmpty()) capisci(frase)?.takeIf { it.sicura } else null

/**
 * Davanti al modello vero: una frase comune diventa la sua azione come se l'avesse scelta lui, senza rete e senza chiave, così
 * «torcia» fa la stessa cosa per la stessa strada.
 */
class PrimaLeFrasi(private val vero: Modello, private val capisci: suspend (String) -> Intesa?) : Modello {
    override val limiti get() = vero.limiti
    override val offerti get() = vero.offerti

    override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
        val ultimo = richiesta.messaggi.lastOrNull()
        // La riga dell'azione dice già tutto: dopo una frase capita qui non c'è altro da rispondere.
        if (ultimo is Messaggio.EsitoDiAzione && ultimo.id.startsWith(NOSTRA)) return@flow emit(NIENTE_SPESO)
        val intesa = (ultimo as? Messaggio.DellUtente)?.let { senzaModello(it.testo, it.allegati, capisci) }
        if (intesa == null || richiesta.azioni.none { it.nome == intesa.azione.nome }) return@flow emitAll(vero.chiedi(richiesta))
        emit(Pezzo.VuoleAzione(NOSTRA + UUID.randomUUID(), intesa.azione.nome, intesa.argomenti))
        emit(NIENTE_SPESO)
    }

    private companion object {
        const val NOSTRA = "senza_modello_"
        val NIENTE_SPESO = Pezzo.Fine(Consumo("", 0, 0, 0))
    }
}
