package red.filo.app.aree.browserazioni

import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import org.json.JSONObject
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.SCRITTA
import red.filo.app.comune.contratti.Seguito

/**
 * «Prenotami il tavolo per due alle 21». Parte senza chiedere, perché chiede dopo: il compito domanda da sé prima di aprire un
 * sito che l'utente non ha nominato, e prima di ogni cosa che non torna indietro.
 */
internal class LavoraNelSito(private val lavori: () -> Lavori) : Azione {
    override val nome = NOME
    override val descrizione = "Lavora da sé dentro un sito, nel browser di Filo: legge, tocca, compila, sceglie, manda. Per prenotare, comprare, riempire moduli, cercare con filtri. " +
        "Va avanti da sola e chiede all'utente i sì che servono: qui di' solo che hai cominciato, in poche parole. Per rispondere a una sua domanda, correggerla o farla riprendere usa «continua»."
    override val parametri = listOf(
        Parametro(FARE, "Cosa", scelte = listOf(COMINCIA, CONTINUA, FERMA)),
        Parametro("compito", "Cosa ottenere, coi dati che l'utente ha detto. Con «continua», la sua risposta", obbligatorio = false),
        Parametro("indirizzo", "La pagina iniziale del sito, con https. Senza, lavora sulla pagina che l'utente ha davanti", obbligatorio = false),
    )
    override val costo = Costo.IN_CHAT

    override fun cosaSuccede(argomenti: JSONObject): String {
        if (argomenti.optString(FARE) == FERMA) return "Fermare il lavoro nel sito"
        val dove = indirizzoDi(argomenti)?.let { "su $it" } ?: "sulla pagina aperta"
        return "Lavorare $dove: ${argomenti.optString("compito")}"
    }

    private fun indirizzoDi(argomenti: JSONObject) = argomenti.optString("indirizzo").trim().takeUnless { it.isEmpty() || it == "null" }?.let { if ("://" in it) it else "https://$it" }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val lavori = lavori()
        if (argomenti.has(APRI)) return apri(lavori, argomenti)
        if (!lavori.servizi.impostazioni.leggi(BrowserAzioni.ACCESO)) return EsitoAzione.NonRiuscita("«${BrowserAzioni.TITOLO}» è spento: si riaccende nella pagina di Filo")
        val eventi = lavori.servizi.filo.flusso(RECENTI).first()
        val domanda = eventi.lastOrNull { it.quando == argomenti.optLong(SCRITTA) && it.cosa is CosaNelFilo.Domanda }?.cosa as? CosaNelFilo.Domanda
        // Le parole dell'utente le dà il filo: quelle che riporta il modello può averle prese da una pagina.
        val parole = argomenti.optString(PAROLE).ifEmpty { domanda?.testo.orEmpty() }
        val compito = argomenti.optString("compito").trim()
        when (argomenti.optString(FARE)) {
            FERMA -> return if (lavori.ferma()) EsitoAzione.Fatta("Fermato") else EsitoAzione.NonRiuscita(NIENTE)
            CONTINUA -> return if (lavori.rispondi(parole.ifEmpty { compito })) EsitoAzione.Fatta("Vado avanti") else EsitoAzione.NonRiuscita(NIENTE)
        }
        if (compito.isEmpty()) return EsitoAzione.NonRiuscita("Manca cosa fare nel sito")
        val puliti = domanda != null && domanda.allegati.isEmpty() && eventi.none { e -> e.cosa.let { it is CosaNelFilo.Risposta && it.haLetto || it is CosaNelFilo.Azione && it.haLetto || it is CosaNelFilo.Domanda && it.allegati.isNotEmpty() } }
        val indirizzo = argomenti.optString("indirizzo").trim().takeUnless { it.isEmpty() || it == "null" }?.let { if ("://" in it) it else "https://$it" }
        if (indirizzo != null && sitoDi(indirizzo).isEmpty()) return EsitoAzione.NonRiuscita("Non è l'indirizzo di un sito")
        val no = lavori.comincia(Compito.Richiesto(parole, compito, indirizzo, puliti))
        return if (no == null) EsitoAzione.Fatta("Ho cominciato: i passi si leggono nel filo") else EsitoAzione.NonRiuscita(no)
    }

    private suspend fun apri(lavori: Lavori, argomenti: JSONObject): EsitoAzione = withContext(lavori.attrezzi.dove) {
        val guidate = lavori.servizi.aree.pagineGuidate
        val pagina = guidate?.ritrova(argomenti.optString(APRI))
        if (pagina != null) guidate.mostra(pagina.chiave) else lavori.servizi.aree.apriIlLink(argomenti.optString("indirizzo"))
        EsitoAzione.Fatta("Aperta")
    }

    companion object {
        const val NOME = "lavora_nel_sito"
        private const val FARE = "fare"
        private const val COMINCIA = "comincia"
        private const val CONTINUA = "continua"
        private const val FERMA = "ferma"
        private const val NIENTE = "Adesso non sto lavorando su nessun sito"

        // Non dichiarati fra i parametri: il modello non li può dare, li usano solo le righe scritte da qui.
        private const val APRI = "_apri"
        private const val PAROLE = "_parole"

        /** Quanto indietro può arrivare un testo di altri che il modello ha ancora davanti. */
        private const val RECENTI = 100

        fun apri(chiave: String, indirizzo: String) = Seguito("Apri", NOME, JSONObject().put(APRI, chiave).put("indirizzo", indirizzo).toString(), resta = true)
        fun ricomincia(parole: String, compito: String, indirizzo: String) =
            Seguito("Ricomincia", NOME, JSONObject().put(FARE, COMINCIA).put(PAROLE, parole).put("compito", compito).put("indirizzo", indirizzo).toString(), resta = true)
    }
}
