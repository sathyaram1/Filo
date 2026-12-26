package red.filo.app.finti

import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.FonteDiRicerca
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** La tabella della ricerca in memoria. Passa le stesse prove di quella vera (RicercaTest). */
class RicercaFinta(voci: List<VoceDiRicerca> = emptyList()) : TabellaDiRicerca {
    private val voci = voci.toMutableList()
    private val imparate = mutableListOf<Triple<String, String, Parola>>()

    override suspend fun scrivi(fonte: String, voci: List<VoceDiRicerca>) {
        require(voci.all { it.fonte == fonte }) { "La fonte $fonte scrive voci di un'altra" }
        this.voci.removeAll { it.fonte == fonte }
        this.voci += voci
    }

    override suspend fun leggi(): List<VoceDiRicerca> =
        voci.map { v -> v.copy(parole = (v.parole + imparate.filter { it.first == v.fonte && it.second == v.chiave }.map { it.third }).distinct()) }

    override suspend fun impara(fonte: String, chiave: String, parola: Parola) {
        require(parola.origine != Origine.NOME) { "Le parole del nome le scrive la fonte" }
        imparate += Triple(fonte, chiave, parola)
    }

    override suspend fun dimentica(fonte: String, chiave: String, testo: String) {
        imparate.removeAll { it.first == fonte && it.second == chiave && it.third.testo == testo }
    }
}

/** Una fonte che scrive sempre le voci che le dai: app inventate, col nome come pacchetto. */
class FonteFinta(override val nome: String = "finta", var nomi: List<String> = listOf("Bussola", "Calcolatrice")) : FonteDiRicerca {
    override suspend fun aggiorna(tabella: TabellaDiRicerca) = tabella.scrivi(nome, nomi.map { voceFinta(it, nome) })
}

fun voceFinta(nome: String, fonte: String = "finta") =
    VoceDiRicerca(fonte, nome.lowercase(), TipoDiVoce.APP, nome, apri = Apertura.App("finta.${nome.lowercase()}", "Principale"))
