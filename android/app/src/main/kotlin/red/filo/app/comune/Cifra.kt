package red.filo.app.comune

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Chi chiude un segreto in modo che lo riapra solo questo telefono. Nelle prove ce n'è una finta: Robolectric non ha il deposito. */
internal interface Cifra {
    fun chiudi(testo: String): String

    /** Niente, se il telefono non la sa più aprire: ripristinato, o con la sicurezza cambiata. */
    fun apri(chiuso: String): String?
}

/** La chiave di cifratura sta nel deposito di Android, da cui non esce: il file delle impostazioni da solo non dice niente. */
internal object CifraDelTelefono : Cifra {
    private const val DEPOSITO = "AndroidKeyStore"

    /** Il nome con cui è nata, per la sola chiave di Anthropic: cambiarlo renderebbe illeggibili quelle già messe. */
    private const val NOME = "chiedi.chiave"
    private const val COME = "AES/GCM/NoPadding"

    /** Due aree possono chiederla insieme alla prima apertura: due chiavi con lo stesso nome renderebbero illeggibile il primo segreto. */
    @Synchronized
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
