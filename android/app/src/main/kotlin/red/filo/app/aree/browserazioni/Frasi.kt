package red.filo.app.aree.browserazioni

import red.filo.app.comune.pulito

// Le righe di un compito le scrive il codice con le parole della pagina: il modello non può addolcire ciò che chiede un sì,
// né dire fatto ciò che non lo è.

private fun fra(testo: String) = "«${testo.pulito()}»"
internal fun nomeDi(tasto: Tasto) = if (tasto.nome.isBlank()) "un tasto senza nome" else fra(tasto.nome)
internal fun detti(valori: List<Pair<String, String>>) = valori.joinToString("\n") { (nome, valore) -> if (nome.isBlank()) valore.pulito() else "${nome.pulito()}: ${valore.pulito()}" }

/** Una scelta che vuole il sì insieme al tasto: le condizioni, o una tendina che manda appena cambia. */
internal data class Scelta(val tasto: Tasto, val valore: String)

/** Cosa, a chi e quanto: tutto ciò che parte col sì, e niente che non parta. */
internal fun conferma(sito: String, tasto: Tasto?, scelte: List<Scelta>, cambiata: Boolean): String = buildList {
    if (cambiata) add("La pagina è cambiata, te lo richiedo.")
    for (s in scelte) add(if (s.tasto.genere == CONDIZIONI) "Accetto ${nomeDi(s.tasto)} su $sito?" else "Scelgo ${fra(s.valore)} in ${nomeDi(s.tasto)} su $sito? La pagina può mandarlo subito.")
    if (tasto != null) {
        add((if (scelte.isEmpty()) "Premo " else "Poi premo ") + nomeDi(tasto) + " su $sito?")
        when (tasto.genere) {
            ACQUISTO -> add((if (tasto.importo.isEmpty()) "Può pagare, e la pagina non dice quanto" else "Può pagare ${tasto.importo}") + (if (tasto.cosa.isBlank()) "." else " per ${fra(tasto.cosa)}."))
            CANCELLA -> add("Può cancellare qualcosa che non torna.")
            CONDIZIONI -> add("Vuol dire accettare delle condizioni.")
            "accesso" -> add("Fa entrare nel tuo account.")
            "ignoto" -> add("La pagina non dice cosa fa.")
        }
        if (tasto.genere != ACQUISTO && tasto.importo.isNotEmpty() && tasto.importo !in tasto.intorno) add("Lì vicino c'è scritto ${tasto.importo}.")
        if (tasto.verso.isNotEmpty()) add("I dati vanno a un altro sito, ${tasto.verso}.")
        if (tasto.aChi.isNotEmpty()) add(tasto.aChi.lines().joinToString("\n") { it.pulito() })
        if (tasto.valori.isNotEmpty()) add("Con scritto:\n" + detti(tasto.valori))
        if (tasto.intorno.isNotBlank()) add("Attorno la pagina dice ${fra(tasto.intorno)}.")
    }
}.joinToString("\n")

internal const val ACQUISTO = "acquisto"
internal const val CANCELLA = "cancella"
internal const val CONDIZIONI = "condizioni"

/** Ciò che ha avuto un sì ed è partito. */
internal data class Partito(val sito: String, val tasto: String, val valori: List<Pair<String, String>>, val importo: String) {
    val frase get() = "ho premuto $tasto su $sito" + (if (importo.isEmpty()) "" else ", $importo") + if (valori.isEmpty()) "" else " (${detti(valori).replace("\n", ", ")})"
}

/** Cosa è successo davvero, segnato mentre succede. */
internal class Registro {
    val partiti = mutableListOf<Partito>()
    val nelCarrello = mutableListOf<String>()
    val rifiutati = mutableListOf<String>()

    /** Scritto nei campi e non ancora mandato. */
    var aMeta = false

    /**
     * La riga di fine lavoro. [conferma]: parole ritrovate nella pagina. [risposta]: del modello. Se il sito non conferma si
     * legge dopo, come cosa capita da Filo: non può far credere partito ciò che non lo è. [perche]: se si è fermato prima.
     */
    fun inFine(sito: String, conferma: String?, risposta: String, perche: String?): String = buildList {
        if (perche != null) add(perche)
        if (partiti.isEmpty() && perche == null && risposta.isNotBlank()) add(risposta.trim())
        if (nelCarrello.isNotEmpty()) add("Ho premuto ${nelCarrello.distinct().joinToString(", ")}")
        if (partiti.isEmpty()) { if (sito.isNotEmpty()) add("Su $sito non ho mandato, pagato o cancellato niente") } else {
            add(partiti.joinToString("; ") { it.frase }.replaceFirstChar { it.uppercase() })
            add(if (conferma != null) "Il sito dice ${fra(conferma)}" else "Il sito non dà una conferma che riesco a leggere: controlla lì")
            if (perche == null && risposta.isNotBlank()) add(if (conferma != null) risposta.trim() else "Dalle pagine ho capito questo: ${risposta.trim()}")
        }
        if (aMeta) add("Ciò che ho scritto nei campi è rimasto lì, non è partito")
        if (rifiutati.isNotEmpty()) add("Non ho premuto ${rifiutati.distinct().joinToString(", ")}: hai detto no")
    }.joinToString(". ") { it.trimEnd('.') } + "."
}
