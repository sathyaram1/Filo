package red.filo.app.aree.riflessione

import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaImparata.Con
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.normalizza

// Restano scritti nel filo: non si cambiano.
internal const val COSE_IMPARATE = "cose_imparate"
internal const val ANNULLA_IMPARATE = "annulla_imparate"
internal const val IMPARA_DI_NOTTE = "impara_di_notte"

internal class ApriLeCoseImparate(private val servizi: Servizi) : Azione {
    override val nome = COSE_IMPARATE
    override val descrizione = "Apre l'elenco delle parole e delle preferenze che Filo ha imparato di notte, dove ognuna si annulla"
    override val costo = Costo.IN_CHAT
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = "Aprire le cose imparate di notte"

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        servizi.navigazione.apri(if (argomenti.optBoolean("perche")) SCHERMATA_PERCHE else SCHERMATA_COSE, argomenti.optString(NOTTE).ifEmpty { null })
        return EsitoAzione.Fatta("Aperte le cose imparate di notte")
    }
}

internal class AnnullaLeCoseImparate(private val servizi: Servizi) : Azione {
    override val nome = ANNULLA_IMPARATE
    override val descrizione = "Fa dimenticare a Filo una parola o una preferenza imparata di notte, o tutto ciò che ha imparato l'ultima notte"
    override val parametri = listOf(Parametro("parola", "La parola da dimenticare, o una parte della preferenza. Senza, tutto ciò che ha imparato l'ultima notte", obbligatorio = false))
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = argomenti.optString("parola").let { if (it.isBlank()) "Annullare ciò che ho imparato l'ultima notte" else "Dimenticare «$it»" }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        val rimetti = argomenti.optBoolean("rimetti")
        val parola = argomenti.optString("parola")
        val tutte = servizi.archivio.riflessione().imparate().first().filter { it.annullata == rimetti }
        val quali = when {
            argomenti.has(NOTTE) -> tutte.filter { it.notte == argomenti.getString(NOTTE) }
            parola.isBlank() -> tutte.filter { it.notte == tutte.maxOf { r -> r.notte } }
            else -> tutte.filter { it.suona == null && normalizza(it.testo) == normalizza(parola) }
                .ifEmpty { tutte.filter { it.suona != null && normalizza(parola) in normalizza(it.testo) } }
        }
        if (quali.isEmpty()) return EsitoAzione.NonRiuscita(if (parola.isBlank()) "Di notte non ho imparato niente da annullare" else "Di notte non ho imparato «$parola»")
        val con = if (parola.isBlank()) Con.LA_NOTTE else Con.DA_SOLA
        servizi.annulla(if (rimetti) quali.daRimettere(con) else quali, annullata = !rimetti, con)
        val frase = if (quali.size == 1) "Dimenticato: ${quali.single().frase}" else "Dimenticate ${quali.size} cose imparate di notte"
        return EsitoAzione.Fatta(frase, ricevuta = JSONArray(quali.map { JSONArray(it.quale) }).toString(), annulla = RIMETTI)
    }

    override suspend fun annulla(ricevuta: String): Boolean {
        val quali = JSONArray(ricevuta).let { tutte -> List(tutte.length()) { i -> tutte.getJSONArray(i).let { q -> List(q.length(), q::getString) } } }
        val righe = servizi.archivio.riflessione().imparate().first().filter { it.quale in quali }
        servizi.annulla(righe, annullata = false)
        return righe.isNotEmpty()
    }
}

internal class ImparaDiNotte(private val servizi: Servizi) : Azione {
    private val argomenti by lazy { Argomento.tutti(servizi.contesto) }
    override val nome = IMPARA_DI_NOTTE
    override val descrizione get() = "Accende o spegne ciò che Filo impara di notte, tutto o un argomento solo: ${argomenti.joinToString { "${it.nome} (${it.titolo})" }}"
    override val parametri get() = listOf(
        Parametro("acceso", "true per accendere, false per spegnere", Parametro.Tipo.SI_NO),
        Parametro("argomento", "Quale argomento. Senza, tutto", obbligatorio = false, scelte = argomenti.map { it.nome }),
    )
    override val costo = Costo.SI_DISFA
    override val senzaRete = true

    override fun cosaSuccede(argomenti: JSONObject) = frase(argomenti.optBoolean("acceso"), di(argomenti))

    private fun di(argomenti: JSONObject) = this.argomenti.find { it.nome == argomenti.optString("argomento") }

    private fun frase(acceso: Boolean, argomento: Argomento?) = when {
        argomento == null -> if (acceso) "Imparo di notte" else "Non imparo più niente di notte"
        acceso -> "Di notte rileggo: ${argomento.titolo.replaceFirstChar { it.lowercase() }}"
        else -> argomento.spento
    }

    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        if (!argomenti.has("acceso")) return EsitoAzione.NonRiuscita("Non so se accendere o spegnere")
        val acceso = argomenti.optBoolean("acceso")
        val argomento = di(argomenti)
        if (argomento == null && argomenti.optString("argomento").isNotBlank()) return EsitoAzione.NonRiuscita("Di notte non rileggo niente che si chiami così")
        val prima = JSONObject().put("accesa", servizi.impostazioni.leggi(ACCESA)).put("spenti", servizi.impostazioni.leggi(SPENTI)).toString()
        if (!acceso) servizi.accendi(false, argomento?.nome)
        else if (!servizi.accendiSeAccetta(argomento?.nome)) return EsitoAzione.NonRiuscita("Resta com'era: di notte non mando niente senza il tuo sì")
        val frase = frase(acceso, argomento)
        // La riga del mattino resta com'è: ciò che è successo va detto in una sua, o il tocco sembrerebbe non fare niente.
        if (argomenti.optBoolean(NEL_FILO)) servizi.filo.aggiungi(CosaNelFilo.Azione(frase, Disfa(nome, prima, RIMETTI)))
        return EsitoAzione.Fatta(frase, ricevuta = prima, annulla = RIMETTI)
    }

    override suspend fun annulla(ricevuta: String): Boolean {
        val prima = JSONObject(ricevuta)
        servizi.impostazioni.scrivi(ACCESA, prima.getBoolean("accesa"))
        servizi.impostazioni.scrivi(SPENTI, prima.getString("spenti"))
        return true
    }
}
