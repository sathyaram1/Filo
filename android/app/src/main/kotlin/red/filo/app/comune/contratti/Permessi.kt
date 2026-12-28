package red.filo.app.comune.contratti

/** Ciò che Filo può vedere o fare solo se glielo si lascia. Niente si chiede all'avvio: solo quando serve. */
interface Permessi {
    fun stato(permesso: Permesso): StatoPermesso

    /**
     * Chiede e aspetta la risposta. Chi chiama ha già mostrato il [Permesso.motivo] nella riga che è stata toccata. Dove
     * Android vuole un interruttore in una sua pagina la apre, e dice quale riga toccare con [Permesso.guida]. Il componente
     * legato al permesso lo accende da sé, e dopo un no lo rispegne.
     */
    suspend fun chiedi(permesso: Permesso): StatoPermesso
}

/** [IN_PARTE]: solo alcune foto. Chiedere ancora le fa cambiare. */
enum class StatoPermesso { DATO, IN_PARTE, MAI_CHIESTO, NEGATO }

/** [motivo]: la riga che lo propone. [guida]: cosa toccare nella pagina di Android, quando il permesso si dà lì. */
enum class Permesso(val motivo: String, val guida: String? = null) {
    PERSONE("Cerca anche fra le persone"),
    CALENDARIO("Fai leggere a Filo i tuoi impegni"),
    FOTOCAMERA("Fai usare a Filo la fotocamera"),
    MICROFONO("Parla a Filo"),
<<<<<<< origin/main
    FOTO_E_FILE("Cerca anche fra foto e file", "Accendi l'accesso ai file per Filo"),

    /** Le immagini soltanto, dove non serve leggere anche gli altri file. */
    FOTO("Fai vedere a Filo le schermate nuove"),
=======
    FOTO("Cerca anche fra le foto"),

    /** Un PDF salvato da un'altra app Android lo mostra solo con l'accesso a tutti i file, foto comprese. */
    FOTO_E_FILE("Cerca anche fra bollette e documenti", "Accendi l'accesso ai file per Filo"),
>>>>>>> ORIG_HEAD
    AVVISI("Fatti avvisare quando la risposta è pronta"),
    USO_DELLE_APP("Fai vedere a Filo quali app usi", "Tocca Filo nell'elenco e accendi l'interruttore"),
    NOTIFICHE("Fai leggere a Filo le notifiche: per ora le conta soltanto, restano qui", "Tocca Filo nell'elenco e accendi l'interruttore"),
    NON_DISTURBARE("Fai cambiare a Filo «Non disturbare»", "Tocca Filo nell'elenco e accendi l'interruttore"),
    INSTALLARE("Fai installare a Filo i suoi aggiornamenti", "Accendi l'interruttore per Filo"),
    CASA("Fai di Filo la casa", "Scegli Filo come app iniziale"),
    ASSISTENTE("Chiama Filo da sopra le altre app", "Scegli Filo come assistente"),
}
