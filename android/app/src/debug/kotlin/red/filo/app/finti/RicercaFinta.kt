package red.filo.app.finti

import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** La tabella della ricerca in memoria. Voci e parole stanno a parte come in quella vera: passa le stesse prove (RicercaTest). */
class RicercaFinta(iniziali: List<VoceDiRicerca> = emptyList()) : TabellaDiRicerca {
    private data class Riga(val fonte: String, val chiave: String, val parola: Parola)

    private val voci = linkedMapOf<Pair<String, String>, VoceDiRicerca>()
    private val parole = linkedSetOf<Riga>()

    init {
        metti(iniziali)
    }

    override suspend fun scrivi(fonte: String, voci: List<VoceDiRicerca>) {
        require(voci.all { it.fonte == fonte }) { "La fonte $fonte scrive voci di un'altra" }
        // Le fonti scrivono insieme, come in quella vera.
        synchronized(this) {
            this.voci.keys.removeAll { it.first == fonte }
            parole.removeAll { it.fonte == fonte && it.parola.origine == Origine.NOME }
            metti(voci)
        }
    }

    private fun metti(nuove: List<VoceDiRicerca>) = nuove.forEach { v ->
        voci[v.fonte to v.chiave] = v
        v.parole.forEach { parole += Riga(v.fonte, v.chiave, it) }
    }

    override suspend fun leggi(): List<VoceDiRicerca> = synchronized(this) {
        val perVoce = parole.groupBy({ it.fonte to it.chiave }) { it.parola }
        voci.values.map { it.copy(parole = perVoce[it.fonte to it.chiave].orEmpty()) }
    }

    override suspend fun impara(fonte: String, chiave: String, parola: Parola) {
        require(parola.origine != Origine.NOME) { "Le parole del nome le scrive la fonte" }
        synchronized(this) {
            togli(fonte, chiave, parola.testo, parola.origine)
            parole += Riga(fonte, chiave, parola)
        }
    }

    private fun togli(fonte: String, chiave: String, testo: String, origine: Origine) =
        parole.removeAll { it.fonte == fonte && it.chiave == chiave && it.parola.testo == testo && it.parola.origine == origine }

    override suspend fun dimentica(fonte: String, chiave: String, testo: String, origine: Origine) {
        require(origine != Origine.NOME) { "Le parole del nome le toglie la fonte" }
        synchronized(this) { parole -= Riga(fonte, chiave, Parola(testo, origine)) }
    }
}

/** Una fonte che scrive sempre le voci che le dai: app inventate, col nome come pacchetto. */
class FonteFinta(override val nome: String = "finta", var nomi: List<String> = listOf("Bussola", "Calcolatrice")) : FonteDiRicerca {
    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(nome, nomi.map { voceFinta(it, nome) })
}

fun voceFinta(nome: String, fonte: String = "finta") =
    VoceDiRicerca(fonte, nome.lowercase(), TipoDiVoce.APP, nome, apri = Apertura.App("finta.${nome.lowercase()}", "Principale"))
