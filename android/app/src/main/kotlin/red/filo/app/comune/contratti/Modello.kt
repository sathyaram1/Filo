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

    /** Quanto ci sta in una domanda sola, per il modello che risponde adesso. */
    val limiti: LimitiDelModello get() = LimitiDelModello()

    /** Quelli fra cui può scegliere chi chiede un [Richiesta.modello]. */
    val offerti: List<Offerto> get() = emptyList()
}

/** [id]: per [Richiesta.modello]. [ingresso] e [uscita]: microdollari per milione di token. */
data class Offerto(val id: String, val nome: String, val ingresso: Long, val uscita: Long) {
    /** Microdollari per [volte] domande, coi token letti e scritti da ognuna. */
    fun costo(volte: Long, letti: Long, scritti: Long): Long = volte * (letti * ingresso + scritti * uscita) / 1_000_000
}

/** I valori di partenza sono quelli dei modelli Claude da un milione di token (platform.claude.com, dicembre 2026). */
data class LimitiDelModello(
    val pagine: Int = 600,

    /** Ne ammette 128 milioni già in base64, che pesa un terzo in più, e il resto della richiesta ha bisogno di posto. */
    val byte: Long = 90_000_000,
    val token: Long = 900_000,

    /** Il lato lungo di una foto e i token che vale: più grande la rimpicciolisce lui. */
    val latoFoto: Int = 2576,
    val tokenFoto: Long = 4_784,

    /** Microdollari per milione di token letti. Nullo se non si sa: allora il costo non si dice. */
    val prezzo: Long? = null,
)

data class Richiesta(
    val messaggi: List<Messaggio>,
    val istruzioni: String = "",
    /** Le azioni che il modello può scegliere: le esegue chi ha chiesto, mai chi porta la risposta. */
    val azioni: List<Azione> = emptyList(),
    /** Quale modello, se non quello delle impostazioni. */
    val modello: String? = null,
    /** La parte di Filo che chiede: la spesa si conta anche per parte (`RigaSpesa.perche`). */
    val perche: String = "modello",
    /** Quanto ragiona prima di rispondere: low, medium, high. Nullo: quanto di solito il modello che risponde. */
    val sforzo: String? = null,
    /** Risponde senza ragionarci prima, se il modello lo permette: oggi solo Haiku, gli altri fanno come con [sforzo]. */
    val subito: Boolean = false,
    /** L'utente non l'ha chiesta: quando resta poco della settimana si ferma lei, per lasciare il posto alle sue domande. */
    val daSola: Boolean = false,
    /** Fra quelle si ferma per prima, un decimo prima della fine della settimana o del tetto: ciò che resta serve alle altre. */
    val cede: Boolean = false,
)

sealed interface Messaggio {
    data class DellUtente(val testo: String, val allegati: List<Allegato> = emptyList()) : Messaggio
    data class DiFilo(val testo: String, val azioni: List<Pezzo.VuoleAzione> = emptyList()) : Messaggio

    /** [foto]: va con [testo], ed è già come può uscire dal telefono. */
    data class EsitoDiAzione(val id: String, val testo: String, val riuscita: Boolean = true, val foto: Foto? = null) : Messaggio
}

/** Un'immagine JPEG che sta solo in memoria. [larga] e [alta]: in pixel. */
class Foto(val byte: ByteArray, val larga: Int, val alta: Int) {
    /** Come li conta Anthropic, che oltre un milione di pixel la rimpicciolisce. */
    val token get() = minOf(larga.toLong() * alta / 750, LimitiDelModello().tokenFoto)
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
 * [frase]: come si dice a chi usa il telefono, dovunque lo si dica. Chi ci mette accanto un invito («· Riprova») parte da qui.
 * Il nome si salva nel filo e con le frasi in attesa: non si cambia più (InTestoTest).
 */
enum class ErroreModello(val frase: String) {
    RETE("Senza rete non posso rispondere"),

    /** Manca o non è buona. */
    CHIAVE("Per rispondere mi serve la chiave"),
    CREDITI("Filo ha finito i crediti"),

    /** Il tetto di spesa messo dall'utente: speso, o con meno posto di quanto può costare questa richiesta. */
    TETTO("Il tetto di spesa del mese non basta"),

    /** Non c'è ancora un posto, o l'owner l'ha sospeso. */
    POSTO("Per ora non posso risponderti"),

    /** Finito il limite della settimana. */
    LIMITE("Per questa settimana ho finito"),

    /** Il fornitore non ce la fa, o ha risposto una cosa che non si capisce: riprovare può servire. */
    ALTRO("Non sono riuscito a rispondere"),
}

/** Le frasi di [ErroreModello.TETTO], per chi sa di quale mese, quanto, e se è speso davvero o una più economica ci starebbe. */
fun spesoIlTetto(mese: String, quanto: String) = "Speso il tetto di $mese, $quanto"
fun puoSuperareIlTetto(mese: String, quanto: String) = "Può superare il tetto di $mese, $quanto"
