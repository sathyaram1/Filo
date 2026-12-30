package red.filo.app.comune.contratti

/** Dire a chi fa Filo che una risposta è sbagliata o offensiva, senza uscire dall'app: per l'IA il Play Store lo pretende. */
interface Segnalazioni {
    enum class Perche(val voce: String) {
        OFFENSIVA("È offensiva o pericolosa"),
        FALSA("Dice cose false"),
        ALTRO("Un altro motivo"),
    }

    /** Resta scritta finché non è partita: senza rete, o con Filo chiuso subito dopo, parte più tardi. */
    suspend fun segnala(risposta: String, domanda: String?, perche: Perche)
}
