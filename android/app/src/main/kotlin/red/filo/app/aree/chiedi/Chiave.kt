package red.filo.app.aree.chiedi

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import red.filo.app.comune.contratti.CHIAVE_DI_ANTHROPIC
import red.filo.app.comune.contratti.Impostazioni

/**
 * La chiave di chi paga. Una nuova si prova prima di prendere il posto di quella buona; senza rete aspetta da una parte.
 * Non è una data class, e niente qui la mette in un testo: ciò che si può mostrare è [Stato].
 */
internal class Chiave(private val impostazioni: Impostazioni, private val cifra: Cifra, private val anthropic: Anthropic) {
    /** [coda]: le ultime lettere di quella buona. */
    data class Stato(val coda: String?, val daProvare: Boolean, val rifiutata: Boolean)

    enum class Esito { BUONA, NON_BUONA, ASPETTA_LA_RETE, NON_E_UNA_CHIAVE }

    fun leggi(): String? = apri(CHIAVE)
    fun daProvare(): Boolean = apri(CHIAVE_DA_PROVARE) != null
    private fun apri(quale: red.filo.app.comune.contratti.Impostazione<String>) = impostazioni.leggi(quale).takeIf { it.isNotEmpty() }?.let(cifra::apri)

    val stato: Flow<Stato> = combine(impostazioni.flusso(CHIAVE), impostazioni.flusso(CHIAVE_DA_PROVARE), impostazioni.flusso(CHIAVE_RIFIUTATA)) { _, _, rifiutata ->
        Stato(leggi()?.takeLast(4), daProvare(), rifiutata)
    }

    suspend fun metti(testo: String): Esito {
        val nuova = CHIAVE_DI_ANTHROPIC.find(testo)?.value ?: return Esito.NON_E_UNA_CHIAVE
        impostazioni.scrivi(CHIAVE_DA_PROVARE, cifra.chiudi(nuova))
        return provaQuellaCheAspetta() ?: Esito.ASPETTA_LA_RETE
    }

    /** → niente, se non ce n'è una da provare. */
    suspend fun provaQuellaCheAspetta(): Esito? {
        val chiusa = impostazioni.leggi(CHIAVE_DA_PROVARE)
        val nuova = chiusa.takeIf { it.isNotEmpty() }?.let(cifra::apri) ?: return null
        val esito = anthropic.prova(nuova)
        // Mentre si provava ne è arrivata un'altra: conta quella.
        if (impostazioni.leggi(CHIAVE_DA_PROVARE) != chiusa) return null
        if (esito == EsitoProva.NON_SO) return Esito.ASPETTA_LA_RETE
        // Una nuova che non va non dice niente di quella che c'era.
        if (esito == EsitoProva.BUONA) {
            impostazioni.scrivi(CHIAVE, cifra.chiudi(nuova))
            impostazioni.scrivi(CHIAVE_RIFIUTATA, false)
        } else if (leggi() == null) {
            impostazioni.scrivi(CHIAVE_RIFIUTATA, true)
        }
        impostazioni.azzera(CHIAVE_DA_PROVARE)
        return if (esito == EsitoProva.BUONA) Esito.BUONA else Esito.NON_BUONA
    }

    fun togli() = listOf(CHIAVE, CHIAVE_DA_PROVARE, CHIAVE_RIFIUTATA).forEach(impostazioni::azzera)
}
