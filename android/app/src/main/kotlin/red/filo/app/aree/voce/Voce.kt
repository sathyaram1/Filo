package red.filo.app.aree.voce

import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Microfono

internal val CHIAVE = Impostazione.testo("voce.chiave", segreta = true)
internal val RIFIUTATA = Impostazione.siNo("voce.rifiutata", false)

/** Se la frase parte da sola dopo l'attesa, o resta nella barra da correggere. */
internal val PARTE_DA_SOLA = Impostazione.siNo("voce.parte_da_sola", true)

/** In secondi: dopo quanto silenzio l'ascolto si chiude, e quanto si aspetta prima di mandare. Come sul PC. */
internal val SILENZIO = Impostazione.intero("voce.silenzio", 2, 1..8)
internal val ATTESA = Impostazione.intero("voce.attesa", 2, 0..10)

/** Della voce che legge, in centesimi. */
internal val VELOCITA = Impostazione.intero("voce.velocita", 100, 50..200)

/** `2026-12:15300`: il mese, e i milionesimi di dollaro spesi. */
internal val SPESO = Impostazione.testo("voce.speso", segreta = true)

/** I modelli che ha servito un escluso, e i nomi di chi serve il primo: separati da `|`. */
internal val MODELLI_FERMI = Impostazione.testo("voce.modelli_fermi", segreta = true)
internal val CHI_TRASCRIVE = Impostazione.testo("voce.chi_trascrive", segreta = true)

/** Il microfono nella barra, e la risposta letta (6.15). */
object Voce : AreaVoce(::attrezziVeri)

/** [attrezzi]: ciò che nelle prove è finto (il server, il microfono, la rete). */
open class AreaVoce internal constructor(private val attrezzi: (Servizi) -> Attrezzi) : Area {
    override val nome = "voce"
    override val impostazioni = listOf(CHIAVE, RIFIUTATA, PARTE_DA_SOLA, SILENZIO, ATTESA, VELOCITA, SPESO, MODELLI_FERMI, CHI_TRASCRIVE)

    override fun microfono(servizi: Servizi): Microfono = AllaBarra(servizi, attrezzi(servizi))
    override fun proposte(servizi: Servizi): List<FonteDiProposte> = listOfNotNull(servizi.allaBarra?.riga)
    override fun azioni(servizi: Servizi): List<Azione> = listOf(CambiaMicrofono(servizi.impostazioni))
    override fun vociDiPagina(servizi: Servizi) = servizi.allaBarra?.vociDiPagina().orEmpty()
    override fun schermate(servizi: Servizi) = servizi.allaBarra?.schermate().orEmpty()
    override fun avvia(servizi: Servizi) { servizi.allaBarra?.ritardi?.avvia() }
}

/** Quella di quest'area, una volta sola per tutta l'app. */
internal val Servizi.allaBarra get() = aree.microfono as? AllaBarra
