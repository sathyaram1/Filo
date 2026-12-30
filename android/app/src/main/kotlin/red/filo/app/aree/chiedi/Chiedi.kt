package red.filo.app.aree.chiedi

import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Rientro

internal val TETTO = Impostazione.intero("chiedi.tetto", 20, 1..1000, Rientro.IL_PIU_BASSO)
internal val MODELLO = Impostazione.scelta("chiedi.modello", ModelloClaude.OPUS)
internal val CHIAVE = Impostazione.testo("chiedi.chiave", segreta = true)
internal val CHIAVE_DA_PROVARE = Impostazione.testo("chiedi.chiave_da_provare", segreta = true)
internal val CHIAVE_RIFIUTATA = Impostazione.siNo("chiedi.chiave_rifiutata", false)

/** «Usa Filo senza chiave»: quella buona resta, e risponde il posto. */
internal val CHIAVE_DA_PARTE = Impostazione.siNo("chiedi.chiave_da_parte", false)

/** Uno dell'elenco dell'owner, col nome di OpenRouter. Vuoto: quello che ha scelto lui. */
internal val MODELLO_DEL_POSTO = Impostazione.testo("chiedi.modello_del_posto")

/** Quanto ci mettono le prime parole di ogni modello, misurato qui, in millisecondi: `OPUS=1800;anthropic/claude-haiku-5.5=600`. */
internal val TEMPI = Impostazione.testo("chiedi.tempi")

/** Una domanda è finita, bene o male, mentre l'utente era altrove: è il momento di proporre gli avvisi. */
internal val ARRIVATA_FUORI = Impostazione.siNo("chiedi.arrivata_fuori", false)

/** Le domande a Filo: porta il modello, la chiave, il tetto e le frasi in attesa della rete (6.4). */
object Chiedi : AreaChiedi(::attrezziVeri)

/** [attrezzi]: ciò che nelle prove è finto (il server, l'orologio, la rete). */
open class AreaChiedi internal constructor(private val attrezzi: (Servizi) -> Attrezzi) : Area {
    override val nome = "chiedi"
    override val impostazioni = listOf(TETTO, MODELLO, CHIAVE, CHIAVE_DA_PROVARE, CHIAVE_RIFIUTATA, CHIAVE_DA_PARTE, MODELLO_DEL_POSTO, TEMPI, ARRIVATA_FUORI)

    override fun domande(servizi: Servizi): Domande = DomandeAFilo(servizi, attrezzi(servizi))
    override fun modello(servizi: Servizi): Modello = servizi.domandeAFilo.modello
    override fun proposte(servizi: Servizi) = listOf(servizi.domandeAFilo.proposte)
    override fun vociDiPagina(servizi: Servizi) = servizi.domandeAFilo.vociDiPagina()
    override fun schermate(servizi: Servizi) = servizi.domandeAFilo.schermate()
    override fun avvia(servizi: Servizi) = servizi.domandeAFilo.motore.avvia()
}

/** Quelle di quest'area, una volta sola per tutta l'app. */
internal val Servizi.domandeAFilo get() = aree.domande as DomandeAFilo
