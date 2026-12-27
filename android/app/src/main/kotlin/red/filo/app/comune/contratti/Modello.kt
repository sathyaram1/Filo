package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow
import org.json.JSONObject

/** Chi risponde alle domande. Chi chiama non sa quale fornitore c'è dietro, né dove sta la chiave. */
interface Modello {
    /**
     * La risposta a pezzi, mentre arriva. Finisce sempre con una [Pezzo.Fine] o un [Pezzo.Errore], e non lancia: il testo
     * già arrivato resta buono. Chi smette di ascoltare interrompe la richiesta.
     */
    fun chiedi(richiesta: Richiesta): Flow<Pezzo>
}

data class Richiesta(
    val messaggi: List<Messaggio>,
    val istruzioni: String = "",
    /** Le azioni che il modello può scegliere: le esegue chi ha chiesto, mai chi porta la risposta. */
    val azioni: List<Azione> = emptyList(),
    /** Quale modello, se non quello delle impostazioni. */
    val modello: String? = null,
)

sealed interface Messaggio {
    data class DellUtente(val testo: String, val allegati: List<Allegato> = emptyList()) : Messaggio
    data class DiFilo(val testo: String, val azioni: List<Pezzo.VuoleAzione> = emptyList()) : Messaggio
    data class EsitoDiAzione(val id: String, val testo: String, val riuscita: Boolean = true) : Messaggio
}

sealed interface Pezzo {
    data class Testo(val testo: String) : Pezzo
    data class VuoleAzione(val id: String, val nome: String, val argomenti: JSONObject) : Pezzo
    data class Fine(val consumo: Consumo) : Pezzo
    data class Errore(val causa: ErroreModello) : Pezzo
}

/** Quanto è costata una risposta. In milionesimi di dollaro, interi: la somma del mese non perde centesimi. */
data class Consumo(val modello: String, val ingresso: Long, val uscita: Long, val microdollari: Long)

/**
 * [frase]: come si dice a chi usa il telefono, sotto la risposta che manca. Il nome si salva nel filo e con le frasi in
 * attesa: non si cambia più (InTestoTest).
 */
enum class ErroreModello(val frase: String) {
    RETE("Senza rete non posso rispondere"),

    /** Manca o non è buona. */
    CHIAVE("Per rispondere mi serve la chiave"),
    CREDITI("Filo ha finito i crediti"),

    /** Il tetto di spesa messo dall'utente. */
    TETTO("È stato speso il tetto del mese"),

    /** Il fornitore non ce la fa, o ha risposto una cosa che non si capisce: riprovare può servire. */
    ALTRO("Non sono riuscito a rispondere: riprova"),
}
