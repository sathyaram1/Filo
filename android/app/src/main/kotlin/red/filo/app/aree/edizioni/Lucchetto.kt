package red.filo.app.aree.edizioni

import android.util.Base64
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Chiude un testo in modo che lo legga solo chi fa Filo: lo stesso formato di `src/shared/feedbackCrypto.js`, che spiega com'è fatto. */
internal class Lucchetto(chiave: String = CHIAVE_DI_FILO) {
    private val curva = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }.getParameterSpec(ECParameterSpec::class.java)
    private val sua = Base64.decode(chiave, SENZA_SEGNI).let { b ->
        val punto = ECPoint(BigInteger(1, b.copyOfRange(1, 33)), BigInteger(1, b.copyOfRange(33, 65)))
        KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(punto, curva))
    }

    fun chiudi(testo: String): String {
        val usaEGetta = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val w = (usaEGetta.public as ECPublicKey).w
        val pubblica = byteArrayOf(4) + w.affineX.in32() + w.affineY.in32()
        val segreto = KeyAgreement.getInstance("ECDH").run { init(usaEGetta.private); doPhase(sua, true); generateSecret() }
        val iv = ByteArray(12).also(SecureRandom()::nextBytes)
        val cifra = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(deriva(segreto, pubblica), "AES"), GCMParameterSpec(128, iv)) }
        return PREFISSO + Base64.encodeToString(byteArrayOf(1) + pubblica + iv + cifra.doFinal(testo.toByteArray()), SENZA_SEGNI)
    }

    internal companion object {
        /** La stessa di `src/shared/feedbackPublicKey.js`: serve solo a chiudere (sentinella in tests/unit/android.test.mjs). */
        const val CHIAVE_DI_FILO = "BM44td2o-xZx_7Wvnx9LMeJLvdpgQU_DwidPKFFkIrHJ2abUMtBKVonlXdTRt3G3wWmtbZago2UCJfB9vnrqso8"
        const val PREFISSO = "FENC1:"
        const val SENZA_SEGNI = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP

        private fun BigInteger.in32() = toByteArray().let { b -> ByteArray((32 - b.size).coerceAtLeast(0)) + b.takeLast(32) }

        /** HKDF-SHA256 senza sale, per 32 byte: un giro solo. */
        fun deriva(segreto: ByteArray, info: ByteArray): ByteArray {
            fun hmac(chiave: ByteArray, dati: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(chiave, "HmacSHA256")); doFinal(dati) }
            return hmac(hmac(ByteArray(32), segreto), info + 1)
        }
    }
}
