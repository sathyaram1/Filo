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

/** Chi chiude un segreto in modo che lo riapra solo questo telefono. Nelle prove ce n'è una finta: Robolectric non ha il deposito. */
internal interface Cifra {
    fun chiudi(testo: String): String

    /** Niente, se il telefono non la sa più aprire: ripristinato, o con la sicurezza cambiata. */
    fun apri(chiuso: String): String?
}

/** La chiave di cifratura sta nel deposito di Android, da cui non esce: il file delle impostazioni da solo non dice niente. */
internal object CifraDelTelefono : Cifra {
    private const val DEPOSITO = "AndroidKeyStore"
    private const val NOME = "chiedi.chiave"
    private const val COME = "AES/GCM/NoPadding"

    private fun segreto(): SecretKey {
        val deposito = KeyStore.getInstance(DEPOSITO).apply { load(null) }
        (deposito.getKey(NOME, null) as? SecretKey)?.let { return it }
        val forma = KeyGenParameterSpec.Builder(NOME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, DEPOSITO).run { init(forma); generateKey() }
    }

    override fun chiudi(testo: String): String {
        val cifra = Cipher.getInstance(COME).apply { init(Cipher.ENCRYPT_MODE, segreto()) }
        return listOf(cifra.iv, cifra.doFinal(testo.toByteArray())).joinToString(".") { Base64.encodeToString(it, Base64.NO_WRAP) }
    }

    override fun apri(chiuso: String): String? = runCatching {
        val (iv, dentro) = chiuso.split('.').map { Base64.decode(it, Base64.NO_WRAP) }
        val cifra = Cipher.getInstance(COME).apply { init(Cipher.DECRYPT_MODE, segreto(), GCMParameterSpec(128, iv)) }
        String(cifra.doFinal(dentro))
    }.getOrNull()
}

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
