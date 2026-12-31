package red.filo.app.aree.riquadro

import org.json.JSONObject
import red.filo.app.comune.Navigazione
import red.filo.app.comune.contratti.Anteprima
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.Seguito

private const val GUARDA = "guarda"

/** Riapre l'anteprima di un riquadro già composto. L'argomento non è fra quelli dichiarati: il modello non lo può dare. */
internal fun guarda(d: Descrizione, parola: String, nota: String? = null) =
    Seguito(parola, MettiRiquadro.NOME, JSONObject().put(GUARDA, d.inJson().putOpt("nota", nota).toString()).toString(), resta = true)

/** Lo prepara e lo fa vedere: in casa lo mette solo il tocco dell'utente. */
internal class MettiRiquadro(private val riquadri: Riquadri) : Azione {
    override val nome = NOME
    override val descrizione = "Compone, o cambia, il riquadro nella schermata di casa del telefono: ora, data, meteo, prossimi impegni, batteria, conto alla rovescia, quotazione di valute e criptovalute, un testo fisso, una lista da spuntare. " +
        "È uno solo, e un altro lo sostituisce. Solo se l'utente vuole tenere qualcosa in vista in casa, o cambiare il riquadro che c'è. Chiamala anche se chiede una cosa che non è in elenco: dice lei cosa manca. L'utente lo vede prima di metterlo."
    override val parametri = listOf(Parametro("richiesta", "Cosa deve mostrare, o cosa cambiare, con le parole dell'utente e tutto ciò che serve: la città, la data, i passi della lista, il testo intero"))
    override val costo = Costo.SI_DISFA

    override fun cosaSuccede(argomenti: JSONObject) = "Preparare un riquadro per la casa: «${argomenti.optString("richiesta")}»"
    override suspend fun anteprima(argomenti: JSONObject): Anteprima? = if (argomenti.optString("richiesta").isBlank()) null else super.anteprima(argomenti)

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        argomenti.optString(GUARDA).ifEmpty { null }?.let { json ->
            riquadri.servizi.navigazione.apri(SCHERMATA, json)
            return EsitoAzione.Fatta("Riquadro")
        }
        val richiesta = argomenti.optString("richiesta").ifBlank { return EsitoAzione.NonRiuscita("Cosa vuoi vedere in casa?") }
        val c = try {
            riquadri.componi.componi(richiesta, riquadri.attuale)
        } catch (no: Rifiuto) {
            return EsitoAzione.NonRiuscita(no.message!!, listOf(Seguito("Riprova", nome, argomenti.toString())))
        }
        riquadri.segnaMancanti(c.manca)
        val manca = c.manca.takeIf { it.isNotEmpty() }?.let { "Nel riquadro non so ancora mostrare: ${it.joinToString(", ")}" }
        val d = c.descrizione ?: return EsitoAzione.NonRiuscita(listOfNotNull(manca, c.nota).joinToString(". "))
        val vedi = guarda(d, "Guardalo", listOfNotNull(manca, c.nota).joinToString(". ").ifEmpty { null })
        // Chi è rimasto a guardare la risposta lo vede subito; chi è andato altrove lo ritrova nel filo.
        riquadri.servizi.navigazione.let { if (it.pila.value.last().schermata == Navigazione.FILO) it.apri(SCHERMATA, JSONObject(vedi.argomenti).getString(GUARDA)) }
        val frase = listOfNotNull(manca, if (manca == null) "Riquadro pronto: ${d.nome}" else "La cosa più vicina: ${d.nome}", c.nota).joinToString(". ")
        return EsitoAzione.Fatta(frase, tocco = vedi, seguiti = listOf(vedi))
    }

    override suspend fun annulla(ricevuta: String) = riquadri.disfa(ricevuta)
    override suspend fun siAnnullaAncora(ricevuta: String) = riquadri.siDisfa(ricevuta)

    companion object {
        const val NOME = "metti_riquadro"
        const val SCHERMATA = "riquadro"
    }
}

internal class TogliRiquadro(private val riquadri: Riquadri) : Azione {
    override val nome = "togli_riquadro"
    override val descrizione = "Toglie il riquadro dalla schermata di casa del telefono."
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = riquadri.attuale?.let { "Togliere dalla casa il riquadro «${it.nome}»" } ?: "Togliere il riquadro dalla casa"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val prima = riquadri.attuale ?: return EsitoAzione.NonRiuscita("In casa non c'è nessun riquadro")
        riquadri.toglieSolo()
        return EsitoAzione.Fatta("Tolto dalla casa il riquadro «${prima.nome}»", riquadri.ricevuta(prima, null), RIMETTI)
    }

    override suspend fun annulla(ricevuta: String) = riquadri.disfa(ricevuta)
    override suspend fun siAnnullaAncora(ricevuta: String) = riquadri.siDisfa(ricevuta)
}
