package red.filo.app.aree.azioni

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOf
import red.filo.app.comune.Intesa
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.cheAspetta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.nelFilo

/**
 * Sotto una frase ferma per la rete, se si capisce cosa voleva, compare la riga che la fa con un tocco: «avvisami fra venti
 * minuti», quando la rete torna, non serve più a niente. Mandata via la riga, la frase resta in attesa e non si ripropone.
 */
internal suspend fun Servizi.proponiLeFrasiInAttesa(capisci: suspend (String) -> Intesa?) {
    val proposte = contesto.getSharedPreferences("frasi_proposte", Context.MODE_PRIVATE)
    val senzaAllegati = allegatiInTesto(emptyList())
    val inCorso = aree.domande?.inCorso ?: flowOf(emptySet())
    combine(archivio.frasi().tutte(), inCorso.distinctUntilChanged()) { frasi, vive -> frasi to frasi.filter { it.perche == ErroreModello.RETE && it.id !in vive } }.collect { (frasi, ferme) ->
        for (f in ferme) {
            val chiave = f.id.toString()
            if (f.allegati != senzaAllegati || proposte.contains(chiave)) continue
            val intesa = capisci(f.testo) ?: continue
            val riga = intesa.azione.anteprima(intesa.argomenti.put(SCRITTA, f.scritta))?.cheAspetta(intesa.azione.nome, f.id) ?: continue
            proposte.edit(commit = true) { putLong(chiave, filo.aggiungi(riga.nelFilo(intesa.azione.nome, f.evento)).id) }
        }
        // La frase è partita, o è stata tolta: la sua proposta la rifarebbe una seconda volta.
        for ((chiave, evento) in proposte.all) {
            if (ferme.any { it.id.toString() == chiave }) continue
            val riga = filo.leggi(evento as Long)?.cosa as? CosaNelFilo.Azione
            val cera = riga?.seguiti?.any { it.frase.toString() == chiave } == true
            if (cera) filo.togli(evento)
            // Di una mandata via si tiene memoria finché c'è la frase: se si ferma di nuovo, non torna.
            if (cera || frasi.none { it.id.toString() == chiave }) proposte.edit(commit = true) { remove(chiave) }
        }
    }
}
