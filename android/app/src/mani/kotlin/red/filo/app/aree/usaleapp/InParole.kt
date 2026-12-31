package red.filo.app.aree.usaleapp

import red.filo.app.comune.contratti.ElementoLetto
import red.filo.app.comune.contratti.EsitoDelGesto
import red.filo.app.comune.contratti.PassoInApp
import red.filo.app.comune.contratti.RuoloLetto
import red.filo.app.comune.contratti.SchermoLetto
import red.filo.app.comune.pulito

// La schermata come la legge il modello, e le righe che legge l'utente: queste le scrive il codice, o il modello potrebbe
// addolcire ciò che è successo.

/** Quanto di una schermata va al modello in una volta: una normale ci sta tre volte, il resto lo chiede se gli serve. */
private const val LUNGA = 6_000

/** [da]: il primo elemento, quando la parte prima è già stata letta. */
internal fun SchermoLetto.perIlModello(nome: String, da: Int = 1): String {
    val righe = elementi.filter { it.numero >= da }.map { it.riga() to it.numero }
    var lette = 0
    val entrano = righe.takeWhile { (r, _) -> (lette == 0 || lette + r.length <= LUNGA).also { lette += r.length } }
    val resto = righe.getOrNull(entrano.size)?.second
    return listOfNotNull(
        "App: $nome" + titolo?.let { ". Schermata: $it" }.orEmpty(),
        if (elementi.isEmpty()) "Non c'è niente da leggere." else null,
        entrano.joinToString("\n") { it.first }.ifEmpty { null },
        resto?.let { "(Ne restano ${righe.size - entrano.size}: guarda da $it.)" },
        if (tagliato) "(La schermata era troppo grande per leggerla tutta.)" else null,
    ).joinToString("\n")
}

private fun ElementoLetto.riga(): String {
    val n = nome?.pulito()
    val cosa = when (ruolo) {
        RuoloLetto.TESTO, RuoloLetto.TITOLO -> return n.orEmpty()
        RuoloLetto.PULSANTE -> "pulsante"
        RuoloLetto.VOCE -> "riga"
        RuoloLetto.CAMPO -> "campo"
        RuoloLetto.SPUNTA -> if (acceso == true) "spunta accesa" else "spunta spenta"
        RuoloLetto.ELENCO -> "elenco che scorre"
    }
    val dentro = when {
        segreto != null -> "riservato all'utente"
        ruolo != RuoloLetto.CAMPO -> null
        valore.isNullOrEmpty() -> "vuoto"
        else -> "c'è scritto «${valore.pulito()}»"
    }
    return listOfNotNull("[$numero] $cosa" + (n?.let { " «$it»" } ?: if (ruolo == RuoloLetto.ELENCO) "" else " senza nome"), dentro, "grigio".takeIf { !attivo }).joinToString(", ")
}

/** Tutto ciò che c'è scritto, per sapere poi da dove viene una parola. */
internal fun SchermoLetto.scritte() = (listOfNotNull(titolo) + elementi.flatMap { listOfNotNull(it.nome, it.valore) }).joinToString("\n")

private const val CORTO = 80
internal fun fra(testo: String) = "«${testo.pulito().let { if (it.length <= CORTO) it else it.take(CORTO) + "…" }}»"
internal fun nomeDi(e: ElementoLetto) = e.nome?.let(::fra) ?: if (e.ruolo == RuoloLetto.ELENCO) "l'elenco" else "un pulsante senza nome"

/** La strada, per la prossima volta: una riga di un elenco può avere dentro una persona, e si dice solo che è una riga. */
internal fun senzaDati(e: ElementoLetto) = if (e.ruolo == RuoloLetto.PULSANTE || e.ruolo == RuoloLetto.CAMPO || e.ruolo == RuoloLetto.SPUNTA) nomeDi(e) else "una riga"

private fun PassoInApp.gesto() = parole.replaceFirstChar(Char::lowercase)
private fun PassoInApp.detto() = "${gesto()} in $app"

private val IN_UN_APP = Parole("Non ho mandato, comprato, salvato o cancellato niente", "L'app mostra", "Non vedo la conferma: controlla lì", "Dall'app ho capito questo:")

/** Ciò che è successo in un compito, coi passi veri. */
internal class ComeAndata(private val passi: List<PassoInApp>) {
    val pesanti = passi.filter { it.pesante && it.esito == EsitoDelGesto.FATTO }
    private val incerti = passi.filter { it.pesante && it.esito == EsitoDelGesto.NON_RIUSCITO }
    private val rifiutati = passi.filter { it.esito == EsitoDelGesto.RIFIUTATO }

    /** Scritto dopo l'ultima cosa che pesa: è ancora lì. Arrivato in fondo, un tocco dopo lo ha già usato (una ricerca fatta). */
    private fun aMeta(fermato: Boolean) = passi.takeLastWhile { (!it.pesante || it.cosa.startsWith(SCRITTO)) && (fermato || !it.cosa.startsWith(TOCCATO)) }
        .any { it.cosa.startsWith(SCRITTO) && it.esito == EsitoDelGesto.FATTO }

    val frasi get() = (pesanti + incerti).map { it.detto() }

    /**
     * La frase di fine lavoro. [conferma]: parole rilette nell'app. [risposta]: del modello; se l'app non conferma si legge dopo,
     * come cosa capita da Filo. [perche]: se si è fermato prima della fine.
     */
    fun inFine(conferma: String?, risposta: String, perche: String?): String = buildList {
        val fatti = (pesanti + incerti).isNotEmpty()
        if (perche != null) add(perche)
        if (!fatti && risposta.isNotBlank()) add(risposta.trim())
        if (!fatti) add("Non ho mandato, comprato, salvato o cancellato niente") else {
            if (pesanti.isNotEmpty()) add("Ho " + pesanti.joinToString("; ") { it.detto() })
            for (i in incerti) add("Non so se è partito: ${i.detto()}")
            add(if (conferma != null) "L'app mostra ${fra(conferma)}" else "Non vedo la conferma: controlla lì")
            if (risposta.isNotBlank()) add(if (conferma != null) risposta.trim() else "Dall'app ho capito questo: ${risposta.trim()}")
        }
        if (aMeta(perche != null)) add("Ciò che ho scritto nei campi è rimasto lì")
        for (r in rifiutati.map { if (it.cosa.startsWith(NO)) it.cosa.removePrefix(NO) else "aperto ${it.app}" }.distinct()) add("Non ho $r: hai detto no")
    }.joinToString(". ") { it.trimEnd('.') } + "."

    private companion object {
        // Come li scrive chi tocca: vedi `PassoInApp.cosa`.
        const val SCRITTO = "Scritto"
        const val TOCCATO = "Toccato"
        const val NO = "Non fatto: "
    }
}
