package red.filo.app.aree.chiedi

import org.json.JSONObject
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.puliti

/** Ciò che si legge sopra il sì e il no. [succede]: la frase della sua anteprima, che dice già tutto. */
internal fun domandaDiConferma(succede: String, perIntero: Boolean): String =
    if (perIntero) "$succede\nFilo ha letto un testo scritto da altri: controlla prima di dire sì." else succede

internal fun manca(azione: Azione, argomenti: JSONObject): String? =
    azione.parametri.filter { it.obbligatorio && argomenti.isNull(it.nome) }.takeIf { it.isNotEmpty() }?.joinToString { it.nome }

internal fun Azione.passata(argomenti: JSONObject, scritta: Long, adesso: Long): Boolean = momento(puliti(argomenti, scritta))?.let { it < adesso } == true
