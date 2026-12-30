package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.Flow

/** Il filo: la linea del tempo unica di domande, risposte e azioni. Chi scrive qui non sa come si vede. */
interface Filo {
    /** Dal più vecchio al più nuovo: gli [quanti] più recenti, e chi ne vuole altri ne chiede di più. */
    fun flusso(quanti: Int = 200): Flow<List<Evento>>

    /**
     * Un pezzo solo, comunque lungo sia il filo: gli ultimi [prima] fino all'evento [id] compreso, e i [dopo] che lo
     * seguono. Se quell'evento non c'è più vale il posto che aveva. Senza [id] il pezzo finisce con l'evento più recente.
     */
    fun intorno(id: Long?, prima: Int, dopo: Int): Flow<Tratto>

    /**
     * Gli eventi che hanno ogni parola di [frase], anche a metà e senza accenti: i gruppi in fondo, poi dal più recente.
     * Se ne arrivano [quanti] possono essercene altri: chi li mostra ne chiede uno in più, e lo dice.
     */
    suspend fun cerca(frase: String, quanti: Int = 50): List<Evento>

    /**
     * [quando]: se la cosa sta prima di adesso, come le notifiche di ieri ritrovate nella tendina, o la risposta sotto una
     * domanda che ha aspettato la rete.
     */
    suspend fun aggiungi(cosa: CosaNelFilo, quando: Long? = null): Evento

    /** Nullo se è stato tolto. */
    suspend fun leggi(id: Long): Evento?

    /** Riscrive un evento che c'è: la risposta che cresce, il gruppo che si riempie. Falso se intanto è stato tolto. */
    suspend fun aggiorna(id: Long, cosa: CosaNelFilo): Boolean

    /** «Togli dal filo». */
    suspend fun togli(id: Long)

    /** Rimette un evento tolto, al posto che aveva. */
    suspend fun rimetti(evento: Evento)

    /** Le domande che hanno quell'argomento, riconosciuto dal suo [chi]: per aggiornarlo, per toglierlo, per sapere se la copia serve ancora. */
    suspend fun conArgomento(chi: String): List<Evento>

    /** Disfa l'azione scritta in quell'evento, una volta sola. */
    suspend fun annulla(id: Long): EsitoAnnulla
}

data class Evento(val id: Long, val quando: Long, val cosa: CosaNelFilo)

/** [dallInizio] e [finoAllaFine]: da quella parte non c'è altro. */
data class Tratto(val eventi: List<Evento>, val dallInizio: Boolean, val finoAllaFine: Boolean)

sealed interface CosaNelFilo {
    data class Domanda(val testo: String, val allegati: List<Allegato> = emptyList()) : CosaNelFilo

    /**
     * Il testo cresce con [Filo.aggiorna]; [finita] dice che non ne arriva altro, anche quando si è interrotta. [domanda]:
     * l'evento a cui risponde. Lo dice chi la scrive: con due domande vicine l'ordine non basta a capirlo. [haLetto]: chi
     * l'ha scritta aveva davanti un testo di altri (una pagina, un allegato, una risposta già segnata), e può riportarlo. Il
     * segno passa così a ciò che si scrive dopo, e finché è nel contesto le azioni che durano o portano fuori chiedono.
     * [fonti]: gli indirizzi dati dalla ricerca, come stanno nel testo. In una risposta che [haLetto] si aprono al primo tocco
     * solo quelli: un altro può averlo composto il modello ingannato, con dentro cose dell'utente.
     */
    data class Risposta(
        val testo: String,
        val finita: Boolean,
        val errore: ErroreModello? = null,
        val domanda: Long? = null,
        val haLetto: Boolean = false,
        val fonti: List<String> = emptyList(),
    ) : CosaNelFilo

    /**
     * [disfa]: come si annulla, se si può. Resta scritto: «Annulla» funziona anche dopo che Filo è stato chiuso. [domanda]:
     * come per la risposta.
     */
    data class Azione(
        val testo: String,
        val disfa: Disfa? = null,
        val annullata: Boolean = false,
        /** Cosa fa il tocco sulla riga: riapre la cosa. */
        val tocco: Seguito? = null,
        /** Cos'altro si può fare: il primo si vede a destra se non c'è [disfa], gli altri nella pressione lunga. */
        val seguiti: List<Seguito> = emptyList(),
        /** Vero se [testo] è una domanda: allora i [seguiti] si vedono tutti, uno per riga. */
        val daScegliere: Boolean = false,
        val domanda: Long? = null,
        /** Vero se [testo] dice cosa farebbe e non è ancora partita: la fa il primo dei [seguiti]. */
        val aspetta: Boolean = false,
        /** Come in [Risposta]: un titolo o un indirizzo può venire da un testo di altri. */
        val haLetto: Boolean = false,
        /** Perché è successo, quando non l'ha chiesto l'utente: si legge in testa alla pressione lunga. */
        val perche: String? = null,
        /** Non va al modello con le domande dopo. Copiarla o trascinarla sulla barra resta un gesto dell'utente. */
        val soloQui: Boolean = false,
    ) : CosaNelFilo

    /**
     * Le cose numerose stanno ripiegate: «64 notifiche, fra cui…». [riferimento]: con cosa l'area ritrova il contenuto.
     * [schermata]: il tocco apre quella, col riferimento come argomento, invece di srotolare le [righe]. [soloQui]: il testo
     * non esce dal telefono. Non va al modello, e chi mostra il gruppo non offre né copia né condivisione.
     */
    data class Gruppo(
        val titolo: String,
        val quanti: Int,
        val righe: List<String>,
        val riferimento: String? = null,
        val schermata: String? = null,
        val soloQui: Boolean = false,
    ) : CosaNelFilo

    data class Nota(val testo: String) : CosaNelFilo
}

/** Tutto ciò che ci si legge, coi segni di chi l'ha scritto: è ciò che si cerca. */
val CosaNelFilo.testoIntero: String
    get() = when (this) {
        is CosaNelFilo.Domanda -> (listOf(testo) + allegati.map { it.nomeBreve }).filter { it.isNotBlank() }.joinToString("\n")
        is CosaNelFilo.Risposta -> testo
        is CosaNelFilo.Azione -> testo
        is CosaNelFilo.Gruppo -> (listOf(titolo) + righe).joinToString("\n")
        is CosaNelFilo.Nota -> testo
    }

/** L'azione che sa disfare e ciò che le serve per farlo: vedi [Azione.annulla]. */
data class Disfa(
    val azione: String,
    val ricevuta: String,
    /** Come si chiama il gesto: «Annulla», «Rimetti» per una cosa tolta, o una parola più precisa come «Spegni». */
    val parola: String = ANNULLA,
    /** Ciò che resta da sapere una volta annullata, sotto la riga. */
    val dopo: String? = null,
) {
    companion object {
        const val ANNULLA = "Annulla"
    }
}

const val RIMETTI = "Rimetti"

/**
 * Una parola di una riga del filo che fa partire un'altra azione, o la stessa con altri [argomenti] (JSON). È un dato, e vale
 * dopo un riavvio. La esegue `Servizi.segui`, e solo da un tocco.
 */
data class Seguito(
    val testo: String,
    val azione: String,
    val argomenti: String,
    /** Vero se apre soltanto e la riga resta com'è; falso se la riga diventa l'esito. */
    val resta: Boolean = false,
    /** La frase in attesa di rete di cui prende il posto: il tocco la toglie, e non parte due volte. */
    val frase: Long? = null,
)

enum class EsitoAnnulla {
    ANNULLATA,

    /** L'evento non è un'azione, non si può disfare o è già stato disfatto. */
    NIENTE_DA_ANNULLARE,

    /** Chi la sapeva disfare ci ha provato e non c'è riuscito: l'evento resta com'era. */
    NON_RIUSCITA,
}
