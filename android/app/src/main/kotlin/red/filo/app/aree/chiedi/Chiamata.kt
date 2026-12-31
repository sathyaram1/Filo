package red.filo.app.aree.chiedi

import android.util.Base64
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.withContext
import okio.utf8Size
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.contratti.Accesso
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.Foto
import red.filo.app.comune.contratti.Impostazioni
import red.filo.app.comune.contratti.ModelloDelPosto
import red.filo.app.comune.contratti.Regia
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.perIlModello
import red.filo.app.comune.contratti.senzaChiavi
import red.filo.app.comune.contratti.tokenDi

/** A quali condizioni parte una richiesta. [modello]: come lo chiama chi la riceve. [nome]: come lo ricorda Filo. */
internal class Strada(val modello: String, val nome: String, val riserva: Riserva, val delPosto: Boolean, val sforzo: String = "medium", val claude: ModelloClaude? = null)

/**
 * L'unica strada verso un modello. Con la chiave dell'utente va ad Anthropic, e senza posto nel tetto non parte. Senza, usa il
 * posto che gli dà l'owner e passa da OpenRouter, con le regole del PC: solo Anthropic, e se non può nessun altro.
 */
internal class Chiamata(
    private val anthropic: Anthropic, private val openRouter: Anthropic, private val chiave: Chiave, private val cassa: Cassa, private val impostazioni: Impostazioni,
    private val accesso: () -> Accesso?,
) {
    /**
     * [modello]: quello scelto, come lo ricorda Filo. [ingresso]: i token da leggere, stimati. [corpo] riceve quanto può scrivere e
     * cercare: con la chiave dell'utente, la prima delle [riserve] che sta nel tetto.
     */
    fun manda(modello: String?, perche: String, ingresso: Long, riserve: List<Riserva> = RISERVE, cede: Boolean = false, corpo: (Strada) -> JSONObject): Flow<Arrivo> = flow {
        val posto = accesso()
        if (chiave.tua || posto == null) diretta(modello, perche, ingresso, riserve, cede, corpo) else colPosto(posto, modello, riserve.first(), corpo)
    }

    private suspend fun FlowCollector<Arrivo>.diretta(scelto: String?, perche: String, ingresso: Long, riserve: List<Riserva>, cede: Boolean, corpo: (Strada) -> JSONObject) {
        val segreta = chiave.leggi() ?: return emit(Arrivo.Guasto(Causa.CHIAVE))
        // Uno scelto col posto può non essere fra quelli di chi paga da sé: la domanda è la stessa, e risponde il suo di sempre.
        val modello = ModelloClaude.di(scelto) ?: impostazioni.leggi(MODELLO).takeIf { scelto?.contains('/') == true } ?: return emit(Arrivo.Guasto(Causa.MODELLO))
        val (riserva, posto) = riserve.firstNotNullOfOrNull { r -> cassa.prenota(modello, perche, r.micro(modello, ingresso), cede)?.let { r to it } }
            ?: return emit(Arrivo.Guasto(Causa.TETTO))
        var uso = Uso(scritti = ingresso)
        var letti = 0L
        var pagata = false
        // Una risposta interrotta non porta il suo conto: si stima, e ciò che ha pensato prima di scrivere si conta largo.
        suspend fun stima() {
            pagata = true
            withContext(NonCancellable) { cassa.paga(posto, modello, uso.copy(uscita = maxOf(uso.uscita, tokenDi(letti).diSolito + PENSIERI)), vero = false) }
        }
        try {
            anthropic.chiedi(segreta, corpo(Strada(modello.id, modello.name, riserva, delPosto = false, claude = modello))).collect { arrivo ->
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

    private suspend fun FlowCollector<Arrivo>.colPosto(accesso: Accesso, scelto: String?, prima: Riserva, corpo: (Strada) -> JSONObject) {
        var riserva = prima
        var rinnovata = false
        while (true) {
            val stato = accesso.pronto()
            if (stato !is StatoDelPosto.Dentro) return emit(Arrivo.Guasto(stato.causa))
            val segreta = accesso.chiave() ?: return emit(Arrivo.Guasto(Causa.COLLEGAMENTO))
            val regia = accesso.regia.value
            val modello = regia.scelto(scelto).let { if (stato.leggera) regia.quandoRestaPoco(it) else it }
            val richiesta = corpo(Strada(modello.id, modello.id, riserva, delPosto = true, sforzo = modello.sforzo, claude = ModelloClaude.di(modello.id)))
                .let { it.put("provider", soloAnthropic(regia.esclusi, conStrumenti = it.has("tools"))) }
            var guasto: Arrivo.Guasto? = null
            var arrivata = false
            openRouter.chiedi(segreta, richiesta).collect { arrivo ->
                if (arrivo is Arrivo.Guasto) guasto = arrivo else { arrivata = true; emit(arrivo) }
                if (arrivo is Arrivo.Letta && !accesso.haServito(arrivo.chi, modello.id)) emit(Arrivo.Fuori("«${arrivo.chi.orEmpty().filter { it.isLetterOrDigit() || it in " .-" }.take(48)}»"))
                if (arrivo is Arrivo.Fine || arrivo is Arrivo.Guasto && arrivo.spesa) accesso.consumato()
            }
            val rotto = guasto ?: return
            val bastano = rotto.bastano ?: 0
            when {
                rotto.causa == Causa.CHIAVE && !arrivata && !rinnovata -> {
                    rinnovata = true
                    if (!accesso.rifiutata(segreta)) return emit(Arrivo.Guasto(accesso.stato.value.takeIf { it !is StatoDelPosto.Dentro }?.causa ?: Causa.ALTRO))
                }
                rotto.causa == Causa.CHIAVE -> return emit(rotto.copy(causa = Causa.ALTRO))
                // Non è finita: è questa risposta che, lunga al massimo, non ci starebbe.
                rotto.causa == Causa.LIMITE && !arrivata && bastano in RISPOSTA_CORTA until riserva.massimoUscita -> riserva = riserva.copy(massimoUscita = bastano)
                rotto.causa != Causa.LIMITE || accesso.finita() -> return emit(rotto)
                // La settimana c'è ancora: è questa domanda che non ci sta, e rifarla uguale non serve.
                rotto.bastano != null -> {
                    val come = if (modello.consumaPoco) "Accorciala" else "Accorciala o scegli un modello che consuma poco"
                    return emit(rotto.copy(causa = Causa.LUNGA, nota = "Per questa domanda non basta ciò che restava della settimana. $come"))
                }
                else -> return emit(rotto.copy(causa = Causa.OCCUPATO))
            }
        }
    }

    private val StatoDelPosto.causa get() = when (this) {
        is StatoDelPosto.InLista -> Causa.LISTA
        is StatoDelPosto.Finito -> Causa.LIMITE
        is StatoDelPosto.Sospeso -> Causa.SOSPESO
        // Anche quando si sta ancora passando dalla chiave al posto: la domanda parte da sola appena c'è.
        is StatoDelPosto.InArrivo, is StatoDelPosto.Irraggiungibile, is StatoDelPosto.NonServe, is StatoDelPosto.Dentro -> Causa.COLLEGAMENTO
    }

    private companion object {
        const val PENSIERI = 1_000L

        /** Sotto, una risposta finirebbe prima di dire qualcosa. */
        const val RISPOSTA_CORTA = 1_024

        /** Il blocco che manda il PC (`providerBlock` in `openrouter.js`, `PRODUCER_ONLY_MODELS`): se Anthropic non può, non risponde nessun altro. */
        fun soloAnthropic(esclusi: List<String>, conStrumenti: Boolean): JSONObject {
            val chi = JSONArray(listOf("anthropic", "claude-on-aws"))
            return JSONObject().put("ignore", JSONArray(esclusi)).put("only", chi).put("order", chi).put("allow_fallbacks", false)
                .apply { if (conStrumenti) put("require_parameters", true) }
        }
    }
}

/** [nome] può essere stato scelto quando rispondeva la chiave dell'utente, o l'owner può averlo tolto dopo. */
internal fun Regia.scelto(nome: String?): ModelloDelPosto =
    modelli.find { it.id == nome } ?: ModelloClaude.di(nome)?.let { claude -> modelli.find { ModelloClaude.di(it.id) == claude } } ?: predefinito

/** Il corpo di una richiesta. L'ordine conta: ciò che non cambia sta davanti, e la memoria di Anthropic lo fa pagare un decimo. */
internal fun corpo(strada: Strada, istruzioni: String, strumenti: List<JSONObject>, messaggi: List<JSONObject>, sforzo: String = strada.sforzo, subito: Boolean = false): JSONObject = JSONObject()
    .put("model", strada.modello)
    .put("max_tokens", strada.riserva.massimoUscita)
    .put("stream", true)
    .put("output_config", JSONObject().put("effort", sforzo))
    // Gli altri modelli rifiutano la richiesta (29/12/2026).
    .apply { if (subito && strada.claude == ModelloClaude.HAIKU) put("thinking", JSONObject().put("type", "disabled")) }
    .apply { if (istruzioni.isNotBlank()) put("system", JSONArray().put(testo(istruzioni).daRicordare())) }
    .apply { if (strumenti.isNotEmpty()) put("tools", JSONArray(strumenti)) }
    .put("messages", JSONArray(messaggi))

internal fun JSONObject.daRicordare(): JSONObject = put("cache_control", JSONObject().put("type", "ephemeral"))

internal fun strumenti(azioni: List<Azione>): List<JSONObject> = azioni.sortedBy { it.nome }.map { it.perIlModello() }

/** La esegue Anthropic, senza che la frase si possa guardare prima: sta solo nella chiamata di [CercaSulWeb], mai in quella che ha davanti la conversazione. */
internal fun ricerca(strada: Strada): JSONObject = JSONObject()
    // OpenRouter non conosce ancora la più nuova.
    .put("type", if (strada.delPosto) "web_search_20260209" else "web_search_20260318").put("name", RICERCA_SUL_WEB)
    .put("max_uses", strada.riserva.ricerche).put("allowed_callers", JSONArray().put("direct"))

internal fun messaggio(ruolo: String, blocchi: List<JSONObject>): JSONObject = JSONObject().put("role", ruolo).put("content", JSONArray(blocchi))

internal fun esito(id: String, testo: String, riuscita: Boolean, foto: Foto? = null): JSONObject = JSONObject().put("type", "tool_result").put("tool_use_id", id)
    .put("content", if (foto == null) senzaChiavi(testo) else JSONArray().put(testo(testo)).put(immagine(foto))).apply { if (!riuscita) put("is_error", true) }

private fun immagine(foto: Foto) = JSONObject().put("type", "image")
    .put("source", JSONObject().put("type", "base64").put("media_type", "image/jpeg").put("data", Base64.encodeToString(foto.byte, Base64.NO_WRAP)))

internal fun JSONArray.oggetti(): List<JSONObject> = List(length()) { getJSONObject(it) }
