package red.filo.app.aree.ricerca

import org.json.JSONObject
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro

// Restano scritti nel filo, per annullare: non si cambiano più.
const val NASCONDI = "nascondi_dalla_ricerca"
const val NON_PROPORRE_PERSONE = "non_proporre_le_persone"

class Nascondi(private val cercatore: () -> Cercatore) : Azione {
    override val nome = NASCONDI
    override val descrizione = "Nasconde un'app, una persona, una chat o un'impostazione dai risultati della ricerca. Scrivendone il nome intero si ritrova"
    override val parametri = listOf(Parametro("nome", "Il nome intero, com'è scritto nei risultati"))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = "Nascondere «${argomenti.optString("nome").trim()}» dalla ricerca"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val nome = argomenti.optString("nome").trim()
        val voce = cercatore().cheSiChiama(nome) ?: return EsitoAzione.NonRiuscita("Non trovo una cosa sola che si chiama «$nome»")
        return EsitoAzione.Fatta(Cercatore.nascosto(voce), cercatore().escludi(voce))
    }

    override suspend fun annulla(ricevuta: String): Boolean = true.also { cercatore().mostra(ricevuta) }
}

/** Dopo due rifiuti Filo smette da sé: questa c'è perché dal filo si possa rimettere. */
class NonProporrePersone(private val cercatore: () -> Cercatore) : Azione {
    override val nome = NON_PROPORRE_PERSONE
    override val descrizione = "Smette di proporre «Cerca anche fra le persone» quando un nome non dà risultati"
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = "Non proporre più «Cerca anche fra le persone»"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        cercatore().nonProporrePiu()
        return EsitoAzione.Fatta(Cercatore.NON_PROPONGO_PIU, "persone")
    }

    override suspend fun annulla(ricevuta: String): Boolean = true.also { cercatore().riproponi() }
}
