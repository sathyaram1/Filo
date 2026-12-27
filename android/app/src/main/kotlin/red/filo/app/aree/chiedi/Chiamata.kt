package red.filo.app.aree.chiedi

import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.withContext
import okio.utf8Size
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.perIlModello
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.contratti.tokenDi

/** L'unica strada verso Anthropic: senza chiave o senza posto nel tetto non parte niente, e ogni chiamata lascia il suo conto. */
internal class Chiamata(private val anthropic: Anthropic, private val chiave: Chiave, private val cassa: Cassa) {
    /**
     * [ingresso]: i token da leggere, stimati. [corpo] riceve quanto può scrivere e cercare. [ricerche]: quante ne erano
     * state promesse, se la conversazione continua: gli strumenti non possono cambiare a metà.
     */
    fun manda(modello: ModelloClaude, perche: String, ingresso: Long, ricerche: Int? = null, corpo: (Riserva) -> JSONObject): Flow<Arrivo> = flow {
        val segreta = chiave.leggi() ?: return@flow emit(Arrivo.Guasto(Causa.CHIAVE))
        val (riserva, posto) = RISERVE.map { it.copy(ricerche = ricerche ?: it.ricerche) }.firstNotNullOfOrNull { r -> cassa.prenota(modello, perche, r.micro(modello, ingresso))?.let { r to it } }
            ?: return@flow emit(Arrivo.Guasto(Causa.TETTO))
        var uso = Uso(scritti = ingresso)
        var letti = 0L
        var pagata = false
        // Una risposta interrotta non porta il suo conto: si stima, e ciò che ha pensato prima di scrivere si conta largo.
        suspend fun stima() {
            pagata = true
            withContext(NonCancellable) { cassa.paga(posto, modello, uso.copy(uscita = maxOf(uso.uscita, tokenDi(letti).diSolito + PENSIERI)), vero = false) }
        }
        try {
            anthropic.chiedi(segreta, corpo(riserva)).collect { arrivo ->
                when (arrivo) {
                    is Arrivo.Letta -> uso = arrivo.uso
                    is Arrivo.Testo -> letti += arrivo.testo.utf8Size()
                    is Arrivo.Cerca -> uso = uso.copy(ricerche = uso.ricerche + 1)
                    is Arrivo.Fine -> { pagata = true; withContext(NonCancellable) { cassa.paga(posto, modello, arrivo.uso, vero = true) } }
                    is Arrivo.Guasto -> if (arrivo.spesa) stima() else { pagata = true; withContext(NonCancellable) { cassa.rendi(posto) } }
                    else -> Unit
                }
                emit(arrivo)
            }
        } finally {
            if (!pagata) stima()
        }
    }

    private companion object {
        /** La seconda è per quando manca poco al tetto: una risposta più corta, prima di fermarsi. */
        val RISERVE = listOf(Riserva(16_000, 5), Riserva(4_000, 1))
        const val PENSIERI = 1_000L
    }
}

/** Il corpo di una richiesta. L'ordine conta: ciò che non cambia sta davanti, e la memoria di Anthropic lo fa pagare un decimo. */
internal fun corpo(modello: ModelloClaude, riserva: Riserva, istruzioni: String, strumenti: List<JSONObject>, messaggi: List<JSONObject>): JSONObject = JSONObject()
    .put("model", modello.id)
    .put("max_tokens", riserva.massimoUscita)
    .put("stream", true)
    .put("output_config", JSONObject().put("effort", "medium"))
    .apply { if (istruzioni.isNotBlank()) put("system", JSONArray().put(testo(istruzioni).daRicordare())) }
    .apply { if (strumenti.isNotEmpty()) put("tools", JSONArray(strumenti)) }
    .put("messages", JSONArray(messaggi))

internal fun JSONObject.daRicordare(): JSONObject = put("cache_control", JSONObject().put("type", "ephemeral"))

internal fun strumenti(azioni: List<Azione>): List<JSONObject> = azioni.sortedBy { it.nome }.map { it.perIlModello() }

internal fun ricerca(riserva: Riserva): JSONObject = JSONObject().put("type", "web_search_20260318").put("name", RICERCA_SUL_WEB)
    .put("max_uses", riserva.ricerche).put("allowed_callers", JSONArray().put("direct"))

internal fun messaggio(ruolo: String, blocchi: List<JSONObject>): JSONObject = JSONObject().put("role", ruolo).put("content", JSONArray(blocchi))

internal fun esito(id: String, testo: String, riuscita: Boolean): JSONObject = JSONObject().put("type", "tool_result").put("tool_use_id", id)
    .put("content", senzaChiavi(testo)).apply { if (!riuscita) put("is_error", true) }

internal fun JSONArray.oggetti(): List<JSONObject> = List(length()) { getJSONObject(it) }
