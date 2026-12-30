package red.filo.app.aree.voce

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import red.filo.app.comune.Cifra
import red.filo.app.comune.contratti.Impostazioni

/** La chiave di chi trascrive: è facoltativa, e senza il microfono non si vede. Ciò che se ne può mostrare è [Stato]. */
internal class Chiave(private val impostazioni: Impostazioni, private val cifra: Cifra, private val router: OpenRouter) {
    /** [coda]: le ultime lettere. */
    data class Stato(val coda: String?, val rifiutata: Boolean)

    enum class Esito { BUONA, NON_BUONA, LA_PROVO_DOPO, NON_E_UNA_CHIAVE }

    fun leggi(): String? = impostazioni.leggi(CHIAVE).takeIf { it.isNotEmpty() }?.let(cifra::apri)

    val cE: Flow<Boolean> = impostazioni.flusso(CHIAVE).map { leggi() != null }.distinctUntilChanged()
    val stato: Flow<Stato> = combine(impostazioni.flusso(CHIAVE), impostazioni.flusso(RIFIUTATA)) { _, rifiutata -> Stato(leggi()?.takeLast(4), rifiutata) }

    /** Una che non va non prende il posto di quella che c'era, e senza rete non si sa se va. */
    suspend fun metti(testo: String): Esito {
        val nuova = FORMA.find(testo)?.value ?: return Esito.NON_E_UNA_CHIAVE
        val esito = router.prova(nuova)
        if (esito == EsitoProva.NON_BUONA) return Esito.NON_BUONA
        if (esito == EsitoProva.NON_SO && leggi() != null) return Esito.LA_PROVO_DOPO
        impostazioni.scrivi(RIFIUTATA, false)
        impostazioni.azzera(MODELLI_FERMI)
        impostazioni.scrivi(CHIAVE, cifra.chiudi(nuova))
        return if (esito == EsitoProva.BUONA) Esito.BUONA else Esito.LA_PROVO_DOPO
    }

    fun togli() = listOf(CHIAVE, RIFIUTATA, MODELLI_FERMI).forEach(impostazioni::azzera)

    private companion object {
        val FORMA = Regex("""sk-or-[A-Za-z0-9_-]{16,}""")
    }
}
