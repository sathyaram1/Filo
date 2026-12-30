package red.filo.app.aree.perte

import kotlinx.coroutines.flow.first
import org.json.JSONObject
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro

// Nessuna di queste manda un messaggio, e nessuna altra lo può fare: vedi TestoToccato.

/** «Chi mi aspetta?» */
class ChiAspetta(private val servizi: Servizi) : Azione {
    override val nome = NOME
    override val descrizione = "Apre l'elenco di chi aspetta una risposta dall'utente, con le risposte già pronte e le notifiche messe da parte. Non manda niente."
    override val costo = Costo.IN_CHAT
    override val senzaRete = true
    override fun cosaSuccede(argomenti: JSONObject) = "Aprire l'elenco di chi aspetta una risposta"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        if (servizi.aree.filtro?.lavora?.first() != true) return EsitoAzione.NonRiuscita("Per sapere chi aspetta mi serve il filtro delle notifiche: si accende dalla pagina di Filo")
        servizi.navigazione.apri(PerTe.ELENCO)
        return EsitoAzione.Fatta("Aperto l'elenco di chi aspetta una risposta")
    }

    companion object { const val NOME = "chi_aspetta" }
}

/** Accendere manda fuori dei messaggi: a parole si arriva alla voce che dice quali, e il sì si dà lì. */
class RispostePronte(private val servizi: Servizi) : Azione {
    override val nome = NOME
    override val descrizione = "Accende o spegne le risposte pronte: i testi che Filo prepara sotto i messaggi di chi aspetta. Per accenderle apre la pagina di Filo, dove l'utente legge cosa viene mandato fuori e le accende."
    override val parametri = listOf(Parametro("accese", "true per accenderle, false per spegnerle", Parametro.Tipo.SI_NO))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true
    override fun cosaSuccede(argomenti: JSONObject) = if (argomenti.optBoolean("accese")) "Aprire la pagina per far preparare le risposte" else "Smettere di preparare le risposte"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val accese = servizi.impostazioni.leggi(PerTe.RISPOSTE)
        return when {
            argomenti.optBoolean("accese") && accese -> EsitoAzione.Fatta("Preparo già le risposte")
            argomenti.optBoolean("accese") -> {
                servizi.navigazione.apri(Navigazione.PAGINA_DI_FILO)
                EsitoAzione.Fatta(if (servizi.aree.filtro?.lavora?.first() == true) "Si accende da «${PerTe.TITOLO}»: lì c'è scritto cosa mando fuori" else "Prima serve il filtro delle notifiche, qui nella pagina di Filo")
            }
            !accese -> EsitoAzione.Fatta("Non sto preparando risposte")
            else -> {
                servizi.impostazioni.scrivi(PerTe.RISPOSTE, false)
                EsitoAzione.Fatta("Non preparo più le risposte. Quelle che hai scritto tu restano", ricevuta = "spente")
            }
        }
    }

    override suspend fun annulla(ricevuta: String): Boolean {
        val base = ricevuta.removePrefix(DELLA_CHAT)
        if (base == ricevuta) servizi.impostazioni.scrivi(PerTe.RISPOSTE, true)
        else {
            servizi.impostazioni.scrivi(PerTe.SPENTE, Motore.scritte(Motore.spente(servizi) - base))
            servizi.archivio.risposte().togliRifiutate(base)
        }
        return true
    }

    companion object {
        const val NOME = "risposte_pronte"

        /** Nella ricevuta: solo una chat, e non tutte. */
        const val DELLA_CHAT = "chat:"
    }
}
