package red.filo.app.finti

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.update
import org.json.JSONObject
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.PaginaGuidata
import red.filo.app.comune.contratti.PagineGuidate
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.SottoIlMessaggio

/** Pagine che sono come dice [risponde]: riceve l'indirizzo e lo script, e dà ciò che darebbe la pagina. [copre]: vedi [PaginaGuidata.daMandare]. */
class PagineGuidateFinte(var chiedePrima: Boolean = false, var copre: (String) -> String = { it }, var risponde: (PaginaGuidataFinta, String) -> String?) : PagineGuidate {
    val aperte = linkedMapOf<String, PaginaGuidataFinta>()
    var davanti: PaginaGuidataFinta? = null

    override fun davanti() = davanti
    override fun apri(indirizzo: String) = PaginaGuidataFinta(this, "p${aperte.size}", indirizzo).also { aperte[it.chiave] = it; davanti = it }
    override suspend fun ritrova(chiave: String) = aperte[chiave]
    override fun mostra(chiave: String) { davanti = aperte[chiave] }
}

/** [tocca]: l'utente ci mette le mani. [detto]: la riga sopra la barra. */
class PaginaGuidataFinta(private val pagine: PagineGuidateFinte, override val chiave: String, indirizzo: String) : PaginaGuidata {
    override val stato = MutableStateFlow(PaginaGuidata.Stato(indirizzo))
    val visitati = mutableListOf(indirizzo)
    var detto: SottoIlMessaggio? = null
        private set
    private var alTocco: (() -> Unit)? = null

    fun tocca() { alTocco?.invoke() }
    override suspend fun chiedePrima() = pagine.chiedePrima
    override fun daMandare(testo: String) = pagine.copre(testo)
    override suspend fun corri(script: String) = pagine.risponde(this, script)
    override fun vai(indirizzo: String) { visitati += indirizzo; stato.update { it.copy(indirizzo = indirizzo) } }

    override fun indietro(): Boolean {
        if (visitati.size < 2) return false
        visitati.removeAt(visitati.lastIndex)
        stato.update { it.copy(indirizzo = visitati.last()) }
        return true
    }

    override fun prendi(alTocco: () -> Unit): () -> Unit {
        this.alTocco = alTocco
        return { this.alTocco = null }
    }

    override fun dici(cosa: SottoIlMessaggio?) { detto = cosa }
}

/**
 * Un modello che segue un copione: a ogni domanda la battuta dopo, che riceve ciò che ha appena letto. Finito il copione
 * chiude il compito. [richieste]: cosa gli è stato mandato. [consumo]: di ogni battuta.
 */
class ModelloACopione(private vararg val battute: (String) -> List<Pezzo>, private val consumo: Consumo = ModelloFinto.CONSUMO) : Modello {
    override val limiti = LimitiDelModello()
    val richieste = mutableListOf<Richiesta>()

    override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
        richieste += richiesta
        val letto = when (val m = richiesta.messaggi.last()) {
            is Messaggio.DellUtente -> m.testo
            is Messaggio.EsitoDiAzione -> m.testo
            is Messaggio.DiFilo -> m.testo
        }
        val battuta = battute.getOrNull(richieste.size - 1) ?: { usa("finito", "risposta" to "Finito") }
        battuta(letto).forEach { emit(it) }
        emit(Pezzo.Fine(consumo))
    }

    companion object {
        private var quale = 0
        fun usa(strumento: String, vararg argomenti: Pair<String, Any>): List<Pezzo> = listOf(Pezzo.VuoleAzione("usa${quale++}", strumento, JSONObject(argomenti.toMap())))
    }
}
