package red.filo.app.comune.lavoro

import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Seguito

// Com'è andato un compito, in un sito e in un'app. Queste righe le scrive il codice: il modello non può dire fatto ciò che non lo è.

/** Ciò che si dice diverso in un sito e in un'app. [niente]: non è partito niente. [conferma] e [tace]: se lì si legge o no una conferma. [capito]: prima di ciò che ha capito il modello. */
internal class Parole(val niente: String?, val conferma: String, val tace: String, val capito: String)

/**
 * Cosa è successo davvero. [fatti]: ha avuto un sì ed è partito, come «premuto «Invia»». [incerti]: forse è partito. [altri]: frasi
 * intere su ciò che non pesa. [aMeta]: scritto nei campi e non mandato.
 */
internal class Andata(private val fatti: List<String>, private val incerti: List<String> = emptyList(), private val altri: List<String> = emptyList(), private val rifiutati: List<String> = emptyList(), private val aMeta: Boolean = false) {
    /**
     * La riga di fine lavoro. [visto]: parole ritrovate lì. [risposta]: del modello; se lì non c'è una conferma si legge dopo, come
     * cosa capita da Filo. [perche]: se si è fermato prima.
     */
    fun inFine(come: Parole, visto: String?, risposta: String, perche: String?): String = buildList {
        val partito = fatti.isNotEmpty() || incerti.isNotEmpty()
        if (perche != null) add(perche)
        if (!partito && risposta.isNotBlank()) add(risposta.trim())
        addAll(altri)
        if (!partito) come.niente?.let(::add) else {
            if (fatti.isNotEmpty()) add("Ho " + fatti.joinToString("; "))
            for (i in incerti) add("Non so se è partito: $i")
            add(if (visto != null) "${come.conferma} $visto" else come.tace)
            if (risposta.isNotBlank()) add(if (visto != null) risposta.trim() else "${come.capito} ${risposta.trim()}")
        }
        if (aMeta) add("Ciò che ho scritto nei campi è rimasto lì, non è partito")
        for (r in rifiutati.distinct()) add("Non ho $r: hai detto no")
    }.joinToString(". ") { it.trimEnd('.') } + "."
}

/** Il compito di adesso, scritto prima e dopo ogni tocco: se Android chiude Filo, alla riapertura si dice cosa controllare. */
internal class SeSiChiude(private val servizi: Servizi, private val dove: Impostazione<String>) {
    /** [nome]: del sito o dell'app. [sta]: ciò che sta toccando. [richiesta]: ciò che serve per ricominciare. */
    fun segna(giro: Giro, nome: String, fatti: List<String>, sta: String?, richiesta: JSONObject) {
        richiesta.put("evento", giro.evento).put("titolo", giro.lavorato).put("nome", nome).put("fatti", JSONArray(fatti)).put("sta", sta)
        servizi.impostazioni.scrivi(dove, richiesta.toString())
    }

    fun finito() { servizi.impostazioni.scrivi(dove, "") }

    /**
     * [mentre]: «usavo». [stavo]: «toccando». [niente]: se non era partito niente. [seguiti]: l'ultimo è anche il tocco sulla riga;
     * con falso non si offre di ricominciare, che rifarebbe ciò che forse è già partito.
     */
    suspend fun racconta(mentre: String, stavo: String, niente: String, seguiti: (JSONObject, Boolean) -> List<Seguito>) {
        val scritto = servizi.impostazioni.leggi(dove).ifEmpty { return }
        finito()
        val era = runCatching { JSONObject(scritto) }.getOrNull() ?: return
        val evento = era.optLong("evento")
        // Lì sopra c'è ancora scritto che lavora.
        (servizi.filo.leggi(evento)?.cosa as? CosaNelFilo.Gruppo)?.let { servizi.filo.aggiorna(evento, it.copy(titolo = era.optString("titolo"))) }
        val fatti = era.optJSONArray("fatti")?.let { f -> (0 until f.length()).map(f::getString) }.orEmpty()
        val sta = era.optString("sta")
        val pulito = fatti.isEmpty() && sta.isEmpty()
        val testo = listOfNotNull(
            "Filo si è chiuso mentre $mentre ${era.optString("nome")}",
            if (fatti.isEmpty()) null else "Prima ho ${fatti.joinToString("; ")}",
            if (sta.isEmpty()) null else "Stavo $stavo $sta, e non so se è partito: controlla lì",
            niente.takeIf { pulito },
        ).joinToString(". ")
        val voci = seguiti(era, pulito)
        servizi.filo.aggiungi(CosaNelFilo.Azione(testo, tocco = voci.lastOrNull(), seguiti = voci, haLetto = true))
    }
}
