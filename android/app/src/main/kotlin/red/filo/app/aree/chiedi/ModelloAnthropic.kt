package red.filo.app.aree.chiedi

import java.util.Collections
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.flow
import org.json.JSONArray
import org.json.JSONObject
import red.filo.app.comune.UN_DOLLARO
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Offerto
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.REGOLA_DEGLI_ARGOMENTI
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.contratti.Token
import red.filo.app.comune.contratti.somma
import red.filo.app.comune.contratti.tokenDi

/** Il modello per le altre aree: stessa strada e stessi limiti delle domande, senza il filo e senza la ricerca sul web. */
internal class ModelloAnthropic(private val qui: DomandeAFilo) : Modello {
    private val servizi = qui.servizi

    /**
     * La prima lettura costa quanto scrivere nella memoria di Anthropic; di un modello che ha due prezzi vale il più alto. Col posto
     * non si paga, e il costo non si dice.
     */
    override val limiti get() = if (!qui.rispondeLaChiave) LimitiDelModello() else
        servizi.impostazioni.leggi(MODELLO).let { m -> LimitiDelModello(prezzo = ((m.prezziLunghi ?: m.prezzi).scrittura * UN_DOLLARO).toLong()) }

    /** Col posto i modelli li decide l'owner: chi ne chiede uno di questi riceve quello, se c'è, o il suo di partenza. */
    override val offerti get() = if (!qui.rispondeLaChiave) emptyList() else ModelloClaude.entries.map { m -> Offerto(m.name, m.nome, (m.prezzi.ingresso * UN_DOLLARO).toLong(), (m.prezzi.uscita * UN_DOLLARO).toLong()) }

    /**
     * I blocchi com'erano, per la prima azione di ognuno: Anthropic li rivuole intatti insieme all'esito, per tutta la conversazione.
     * La più lunga è un lavoro in un sito, che va avanti finché l'utente dice «Continua».
     */
    private val interi = Collections.synchronizedMap(object : LinkedHashMap<String, JSONArray>() {
        override fun removeEldestEntry(eldest: Map.Entry<String, JSONArray>) = size > 500
    })

    override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
        val restaPoco = !qui.rispondeLaChiave && qui.accesso?.stato?.value.let { it is StatoDelPosto.Finito || it is StatoDelPosto.Dentro && (it.leggera || richiesta.cede && it.quasi) }
        if (richiesta.daSola && restaPoco) return@flow emit(Pezzo.Errore(ErroreModello.LIMITE))
        val modello = richiesta.modello ?: qui.scelto()
        val (messaggi, pesati) = try {
            messaggi(richiesta.messaggi)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            return@flow emit(Pezzo.Errore(ErroreModello.ALTRO))
        }
        val strumenti = strumenti(richiesta.azioni)
        // Con degli strumenti si torna qui a ogni passo, con la stessa conversazione più un pezzo: quella di prima costa un decimo.
        if (strumenti.isNotEmpty()) messaggi.lastOrNull()?.getJSONArray("content")?.oggetti()?.lastOrNull()?.daRicordare()
        val conAllegati = richiesta.messaggi.any { it is Messaggio.DellUtente && it.allegati.isNotEmpty() }
        val istruzioni = if (conAllegati && REGOLA_DEGLI_ARGOMENTI !in richiesta.istruzioni) "${richiesta.istruzioni}\n\n$REGOLA_DEGLI_ARGOMENTI".trim() else richiesta.istruzioni
        val scritti = tokenDi(istruzioni + strumenti.joinToString("")) + richiesta.messaggi.map { it.peso() }.somma()
        var strada: Strada? = null
        qui.chiamata.manda(modello, richiesta.perche, (scritti + pesati).alMassimo, cede = richiesta.cede) { s -> strada = s; corpo(s, istruzioni, strumenti, messaggi, richiesta.sforzo ?: s.sforzo, richiesta.subito) }.collect { arrivo ->
            when (arrivo) {
                is Arrivo.Testo -> emit(Pezzo.Testo(arrivo.testo))
                is Arrivo.Fine -> finisci(strada!!, arrivo)
                is Arrivo.Guasto -> emit(Pezzo.Errore(arrivo.causa.perGliAltri()))
                else -> Unit
            }
        }
    }

    private suspend fun FlowCollector<Pezzo>.finisci(strada: Strada, fine: Arrivo.Fine) {
        if (fine.perche == "refusal") return emit(Pezzo.Errore(ErroreModello.ALTRO))
        if (fine.perche == "tool_use") {
            val azioni = fine.contenuto.oggetti().filter { it.optString("type") == "tool_use" }
            azioni.firstOrNull()?.let { interi[it.getString("id")] = fine.contenuto }
            azioni.forEach { emit(Pezzo.VuoleAzione(it.getString("id"), it.getString("name"), it.optJSONObject("input") ?: JSONObject())) }
        }
        // Col posto non ha speso niente lui.
        emit(Pezzo.Fine(Consumo(strada.modello, fine.uso.ingresso, fine.uso.uscita, if (strada.delPosto) 0 else strada.claude?.costo(fine.uso) ?: 0)))
    }

    /** I messaggi, e quanto pesano i loro allegati. */
    private suspend fun messaggi(da: List<Messaggio>): Pair<List<JSONObject>, Token> {
        val domande = da.filterIsInstance<Messaggio.DellUtente>()
        val preparate = servizi.argomenti.perIlModello(domande)
        val fatti = mutableListOf<Pair<String, MutableList<JSONObject>>>()
        fun metti(ruolo: String, blocchi: List<JSONObject>) {
            if (fatti.lastOrNull()?.first == ruolo) fatti.last().second += blocchi else fatti += ruolo to blocchi.toMutableList()
        }
        val pronte = preparate.iterator()
        for (m in da) when (m) {
            is Messaggio.DellUtente -> metti("user", pronte.next().blocchi())
            is Messaggio.EsitoDiAzione -> metti("user", listOf(esito(m.id, m.testo, m.riuscita, m.foto)))
            is Messaggio.DiFilo -> metti("assistant", m.azioni.firstOrNull()?.let { interi[it.id] }?.oggetti() ?: rifatti(m))
        }
        return fatti.map { (ruolo, blocchi) -> messaggio(ruolo, blocchi) } to servizi.argomenti.pesoDi(domande.map { it.allegati }, preparate)
    }

    private fun rifatti(m: Messaggio.DiFilo) = listOfNotNull(m.testo.trimEnd().takeIf { it.isNotEmpty() }?.let(::testo)) +
        m.azioni.map { JSONObject().put("type", "tool_use").put("id", it.id).put("name", it.nome).put("input", it.argomenti) }

    private fun Messaggio.peso() = when (this) {
        is Messaggio.DellUtente -> tokenDi(testo)
        is Messaggio.DiFilo -> tokenDi(testo + azioni.joinToString("") { it.argomenti.toString() })
        is Messaggio.EsitoDiAzione -> tokenDi(testo) + Token(foto?.token ?: 0)
    }
}

private fun Causa.perGliAltri() = when (this) {
    Causa.RETE, Causa.COLLEGAMENTO -> ErroreModello.RETE
    Causa.LISTA, Causa.SOSPESO -> ErroreModello.POSTO
    Causa.LIMITE -> ErroreModello.LIMITE
    Causa.CHIAVE -> ErroreModello.CHIAVE
    Causa.CREDITI -> ErroreModello.CREDITI
    Causa.TETTO -> ErroreModello.TETTO
    Causa.OCCUPATO, Causa.MODELLO, Causa.LUNGA, Causa.ALTRO -> ErroreModello.ALTRO
}
