package red.filo.app.comune.contratti

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Ciò che Filo può vedere o fare solo se glielo si lascia. Niente si chiede all'avvio: solo quando serve. */
interface Permessi {
    fun stato(permesso: Permesso): StatoPermesso

    /**
     * Chiede e aspetta la risposta. Chi chiama ha già mostrato il [Permesso.motivo] nella riga che è stata toccata. Se il
     * permesso ha una [dichiarazione], prima di Android la mostra Filo, e un «Non ora» finisce lì: dà
     * [StatoPermesso.MAI_CHIESTO], anche se Android aveva già detto di no. Dove Android vuole un interruttore in una sua pagina la apre, e dice quale riga toccare con [Permesso.guida]. Il componente legato al
     * permesso lo accende da sé, e dopo un no lo rispegne.
     */
    suspend fun chiedi(permesso: Permesso): StatoPermesso

    /** Falso se questa edizione non può averlo: allora la voce che lo propone non si mostra. */
    fun esiste(permesso: Permesso): Boolean = true

    /** Mostra cosa sta per uscire dal telefono e aspetta un sì, per ciò che parte senza un permesso di Android. */
    suspend fun accetta(dichiarazione: Dichiarazione): Boolean = true

    /** La dichiarazione che aspetta una risposta. La disegna la finestra davanti, sopra qualunque schermata. */
    val daDire: StateFlow<DaAccettare?> get() = NIENTE_DA_DIRE
}

private val NIENTE_DA_DIRE = MutableStateFlow<DaAccettare?>(null)

/** Cosa Filo legge, perché e dove va: il Play Store la vuole subito prima di ogni permesso delicato, e in parole piene. */
data class Dichiarazione(val titolo: String, val testo: String)

class DaAccettare(val dichiarazione: Dichiarazione, val rispondi: (Boolean) -> Unit)

/** [IN_PARTE]: solo alcune foto. Chiedere ancora le fa cambiare. */
enum class StatoPermesso { DATO, IN_PARTE, MAI_CHIESTO, NEGATO }

/** [motivo]: la riga che lo propone. [guida]: cosa toccare nella pagina di Android, quando il permesso si dà lì. */
enum class Permesso(val motivo: String, val guida: String? = null) {
    PERSONE("Cerca anche fra le persone"),
    CALENDARIO("Fai leggere a Filo i tuoi impegni"),
    FOTOCAMERA("Fai usare a Filo la fotocamera"),
    MICROFONO("Parla a Filo"),

    /** Un PDF salvato da un'altra app Android lo mostra solo con l'accesso a tutti i file, foto comprese. */
    FOTO_E_FILE("Cerca anche fra bollette e documenti", "Accendi l'accesso ai file per Filo"),

    /** Foto e video soltanto, dove non serve leggere anche gli altri file. */
    FOTO("Cerca anche fra le foto"),
    AVVISI("Fatti avvisare quando la risposta è pronta"),
    USO_DELLE_APP("Fai vedere a Filo quali app usi", "Tocca Filo nell'elenco e accendi l'interruttore"),
    NOTIFICHE("Fai leggere a Filo le notifiche: restano qui finché non accendi il filtro", "Tocca Filo nell'elenco e accendi l'interruttore"),
    NON_DISTURBARE("Fai cambiare a Filo «Non disturbare»", "Tocca Filo nell'elenco e accendi l'interruttore"),
    INSTALLARE("Fai installare a Filo i suoi aggiornamenti", "Accendi l'interruttore per Filo"),
    CASA("Fai di Filo la casa", "Scegli Filo come app iniziale"),
    ASSISTENTE("Chiama Filo da sopra le altre app", "Scegli Filo come assistente"),
    LINK("Apri i link con Filo", "Scegli Filo come browser"),

    /** Per un sito che la chiede, dopo il sì a quel sito. */
    POSIZIONE("Fai sapere a Filo dove sei"),
}

/**
 * Nulla dove non si legge niente di chi lo usa. Un permesso si chiede una volta sola: il suo testo dice tutti gli usi, anche
 * quello che comincia dopo. Ogni frase è collegata al codice in android/play/garanzie.md.
 */
val Permesso.dichiarazione: Dichiarazione?
    get() = when (this) {
        Permesso.PERSONE -> Dichiarazione(
            "Filo legge la tua rubrica",
            "Filo legge nomi, numeri, email e aziende dei tuoi contatti, per trovare una persona mentre scrivi, chiamarla o scriverle. La rubrica resta su " +
                "questo telefono. Il nome e il numero di chi chiami, o a cui scrivi, con Filo vanno ad Anthropic con le domande dei tre giorni dopo. " +
                "Se «Impara di notte» è acceso, di notte esce il nome di chi hai aperto dopo una ricerca a vuoto.",
        )
        Permesso.USO_DELLE_APP -> Dichiarazione(
            "Filo legge quali app usi",
            "Filo legge quali app apri e a che ora, anche quando è chiuso, per metterti sotto il dito quelle che ti servono adesso. Resta su questo telefono. " +
                "Se «Impara di notte» è acceso, quale app hai aperto dopo una ricerca a vuoto arriva ad Anthropic, che cerca la parola giusta.",
        )
        Permesso.NOTIFICHE -> Dichiarazione(
            "Filo legge le tue notifiche",
            "Filo legge le notifiche di tutte le app, anche quando è chiuso: chi scrive, cosa c'è scritto e l'ora, per raccoglierle nel filo. Restano su questo " +
                "telefono. Vanno ad Anthropic solo se accendi «Togli il rumore dalle notifiche», che prima ti dice cosa manda, o se ne porti una in una domanda. Copre i codici che riconosce, e di banche, pagamenti e salute segna solo che è arrivata una notifica.",
        )
        Permesso.FOTOCAMERA -> Dichiarazione(
            "Filo usa la fotocamera",
            "Un sito la usa solo se gli dici di sì: vede ciò che inquadri finché la pagina resta aperta, o riceve la foto che scatti per lui. Cosa ne fa lo decide il sito.\n\n" +
                "Per i codici QR, se li accendi, Filo la usa due secondi al massimo mentre inquadri qualcosa: quelle immagini non si salvano e non escono dal telefono.",
        )
        Permesso.MICROFONO -> Dichiarazione(
            "Filo usa il microfono",
            "Quando detti, Filo registra la tua voce per scriverla al posto tuo. La registrazione va a OpenRouter, che la fa trascrivere, e da questo telefono si cancella appena è scritta.\n\n" +
                "Un sito lo usa solo se gli dici di sì: sente ciò che dici finché la pagina resta aperta. Cosa ne fa lo decide il sito.",
        )
        Permesso.POSIZIONE -> Dichiarazione(
            "Filo dice a un sito dove sei",
            "Un sito che chiede dove sei riceve il punto in cui ti trovi solo se gli dici di sì, finché la pagina resta aperta. Cosa ne fa lo decide il sito. " +
                "Filo non lo usa per sé e non lo conserva.",
        )
        Permesso.FOTO -> Dichiarazione(
            "Filo legge le tue foto",
            "Filo legge foto e schermate di questo telefono, per trovarle quando le cerchi e per leggere i codici QR nelle schermate nuove. Restano qui: una foto esce solo se la alleghi a una domanda.",
        )
        Permesso.FOTO_E_FILE -> Dichiarazione(
            "Filo legge i tuoi file",
            "Filo legge foto, documenti e altri file di questo telefono, per trovarli quando li cerchi. Restano qui: un file esce solo se lo alleghi a una domanda.",
        )
        else -> null
    }
