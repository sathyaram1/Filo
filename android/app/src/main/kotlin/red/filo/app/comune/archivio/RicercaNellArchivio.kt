package red.filo.app.comune.archivio

import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** La tabella vera della ricerca. */
class RicercaNellArchivio(private val tabella: TabellaRicerca) : TabellaDiRicerca {
    override suspend fun scrivi(fonte: String, voci: List<VoceDiRicerca>) {
        require(voci.all { it.fonte == fonte }) { "La fonte $fonte scrive voci di un'altra" }
        tabella.riscrivi(
            fonte,
            voci.map { RigaRicerca(fonte, it.chiave, it.tipo.name, it.nome, it.sottotitolo, it.icona?.inTesto(), it.peso, it.apri.inTesto()) },
            voci.flatMap { v -> v.parole.map { RigaParola(fonte, v.chiave, it.testo, it.origine.name, it.peso) } },
            Origine.NOME.name,
        )
    }

    override suspend fun leggi(): List<VoceDiRicerca> {
        val (voci, parole) = tabella.tutto()
        val perVoce = parole.groupBy({ it.fonte to it.chiave }) { Parola(it.testo, Origine.valueOf(it.origine), it.peso) }
        return voci.map {
            VoceDiRicerca(
                it.fonte, it.chiave, TipoDiVoce.valueOf(it.tipo), it.nome, it.sottotitolo, it.icona?.let(::iconaDaTesto),
                perVoce[it.fonte to it.chiave].orEmpty(), it.peso, aperturaDaTesto(it.apri),
            )
        }
    }

    override suspend fun impara(fonte: String, chiave: String, parola: Parola) {
        require(parola.origine != Origine.NOME) { "Le parole del nome le scrive la fonte" }
        tabella.mettiParole(listOf(RigaParola(fonte, chiave, parola.testo, parola.origine.name, parola.peso)))
    }

    override suspend fun dimentica(fonte: String, chiave: String, testo: String, origine: Origine) {
        require(origine != Origine.NOME) { "Le parole del nome le toglie la fonte" }
        tabella.dimentica(fonte, chiave, testo, origine.name)
    }
}
