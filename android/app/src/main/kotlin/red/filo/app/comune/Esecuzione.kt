package red.filo.app.comune

import android.util.Log
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.cancellation.CancellationException
import org.json.JSONObject
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.Seguito

// L'unica strada per far partire un'azione, chiunque l'abbia scelta: qui si scrive la sua riga nel filo, e qui si ferma ciò
// che viene da un testo di altri. Regole: patterns/android-aree-e-contratti.md.

class Eseguita(val evento: Evento, val esito: EsitoAzione)

/**
 * [daFuori]: fra ciò che il modello ha letto c'è un testo che l'utente non ha scritto (un allegato, una notifica, una pagina).
 * Allora non parte niente: resta la riga di ciò che farebbe, e la fa il tocco. [scritta]: quando è stata scritta la frase.
 * [domanda]: il suo evento nel filo.
 */
suspend fun Servizi.esegui(azione: Azione, argomenti: JSONObject, daFuori: Boolean, scritta: Long = System.currentTimeMillis(), domanda: Long? = null): Eseguita {
    // Solo i parametri dichiarati: gli altri li usano i seguiti, e chi scrive da fuori non deve poterli dare.
    val puliti = JSONObject().put(SCRITTA, scritta)
    for (p in azione.parametri) argomenti.opt(p.nome)?.takeIf { it != JSONObject.NULL }?.let { puliti.put(p.nome, it) }
    val esito = if (daFuori) azione.anteprima(puliti)?.cheAspetta(azione.nome) ?: EsitoAzione.NonRiuscita(NON_CAPITO) else azione.prova(puliti)
    return Eseguita(filo.aggiungi(esito.nelFilo(azione.nome, domanda)), esito)
}

/** Il tocco su una parola della riga. Due tocchi sulla stessa la fanno partire una volta sola. */
suspend fun Servizi.segui(evento: Long, seguito: Seguito) {
    if (!inCorso.add(evento)) return
    try {
        val riga = filo.leggi(evento)?.cosa as? CosaNelFilo.Azione ?: return
        if (riga.tocco != seguito && seguito !in riga.seguiti) return
        val azione = aree.azioni.find { it.nome == seguito.azione } ?: return
        if (seguito.frase != null) {
            // Prima la riga e poi la frase: chi guarda le frasi in attesa toglie le proposte rimaste senza la loro.
            filo.aggiorna(evento, riga.copy(seguiti = emptyList()))
            if (archivio.frasi().togli(seguito.frase) == 0) return filo.togli(evento)
        }
        val esito = azione.prova(JSONObject(seguito.argomenti))
        if (!seguito.resta) filo.aggiorna(evento, esito.nelFilo(azione.nome, riga.domanda))
        else if (esito is EsitoAzione.NonRiuscita) filo.aggiungi(esito.nelFilo(azione.nome, riga.domanda))
    } finally {
        inCorso.remove(evento)
    }
}

private val inCorso: MutableSet<Long> = ConcurrentHashMap.newKeySet()

private const val NON_CAPITO = "Non ho capito cosa fare: scrivilo in un altro modo"

/** La riga che aspetta un tocco. */
fun Anteprima.cheAspetta(azione: String, frase: Long? = null) =
    EsitoAzione.NonRiuscita(this.frase, listOf(Seguito(invito, azione, argomenti.toString(), frase = frase)))

private suspend fun Azione.prova(argomenti: JSONObject): EsitoAzione = try {
    esegui(argomenti)
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    Log.w("Filo", "$nome non riuscita", e)
    EsitoAzione.NonRiuscita("Non ci sono riuscito", listOf(Seguito("Riprova", nome, argomenti.toString())))
}

fun EsitoAzione.nelFilo(azione: String, domanda: Long?) = when (this) {
    is EsitoAzione.Fatta -> CosaNelFilo.Azione(frase, ricevuta?.let { Disfa(azione, it, annulla, dopo) }, tocco = tocco, seguiti = seguiti, domanda = domanda)
    is EsitoAzione.NonRiuscita -> CosaNelFilo.Azione(frase, seguiti = seguiti, daScegliere = daScegliere, domanda = domanda)
}
