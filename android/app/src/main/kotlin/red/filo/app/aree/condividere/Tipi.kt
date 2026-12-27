package red.filo.app.aree.condividere

import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset

/** Cosa c'è davvero in un file. Il tipo che l'altra app dichiara a volte è sbagliato, e manca del tutto in un gruppo misto. */
internal enum class Tipo {
    PDF, FOTO, TESTO, VIDEO, AUDIO, ARCHIVIO, DOCUMENTO, VUOTO, SCONOSCIUTO;

    /** Perché non lo si prende. Nulla se Filo lo sa leggere. */
    val frase: String?
        get() = when (this) {
            PDF, FOTO, TESTO -> null
            VIDEO -> "Il video non lo so leggere."
            AUDIO -> "L'audio non lo so leggere."
            ARCHIVIO -> "Un archivio non lo so leggere. Mandami i file che ci sono dentro."
            DOCUMENTO -> "Questo documento non lo so leggere. Mandamelo in PDF."
            VUOTO -> "Questo file è vuoto."
            SCONOSCIUTO -> "Questo file non lo so leggere."
        }
}

/** Quanti byte bastano a [riconosci]. */
internal const val INIZIO = 8_192

/** [inizio]: i primi [INIZIO] byte, o tutto il file se è più corto. */
internal fun riconosci(inizio: ByteArray): Tipo {
    if (inizio.isEmpty()) return Tipo.VUOTO
    val latino = String(inizio, Charsets.ISO_8859_1)
    fun comincia(vararg segni: String) = segni.any { latino.startsWith(it) }
    if (latino.take(1024).contains("%PDF-")) return Tipo.PDF
    return when {
        comincia("\u0089PNG", "\u00FF\u00D8\u00FF", "GIF8") -> Tipo.FOTO
        comincia("BM") && inizio.size > 26 && inizio.sliceArray(6..9).all { it.toInt() == 0 } -> Tipo.FOTO
        comincia("RIFF") -> when (latino.drop(8).take(4)) { "WEBP" -> Tipo.FOTO; "WAVE" -> Tipo.AUDIO; else -> Tipo.VIDEO }
        latino.drop(4).startsWith("ftyp") -> when (latino.drop(8).take(4)) {
            "heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1", "avif", "avis" -> Tipo.FOTO
            "M4A ", "M4B " -> Tipo.AUDIO
            else -> Tipo.VIDEO
        }
        comincia("\u001A\u0045\u00DF\u00A3", "\u0000\u0000\u0001\u00BA", "\u0000\u0000\u0001\u00B3", "FLV\u0001") -> Tipo.VIDEO
        comincia("ID3", "OggS", "fLaC", "#!AMR", "\u00FF\u00FB", "\u00FF\u00F3", "\u00FF\u00F2", "\u00FF\u00F1", "\u00FF\u00F9") -> Tipo.AUDIO
        // Un documento di Word, di Excel o di LibreOffice è un archivio con dentro questi nomi.
        comincia("PK\u0003\u0004") -> if (listOf("[Content_Types].xml", "word/", "xl/", "ppt/", "mimetype").any { it in latino.take(256) }) Tipo.DOCUMENTO else Tipo.ARCHIVIO
        comincia("\u00D0\u00CF\u0011\u00E0") -> Tipo.DOCUMENTO
        comincia("\u001F\u008B", "7z\u00BC\u00AF", "Rar!", "BZh", "\u00FD7zXZ", "PK\u0005\u0006") -> Tipo.ARCHIVIO
        comincia("\u00FF\u00FE", "\u00FE\u00FF") -> Tipo.TESTO
        // Un testo non ha segni di controllo, a parte gli a capo e le tabulazioni.
        inizio.none { it in 0..8 || it in 14..26 } -> Tipo.TESTO
        else -> Tipo.SCONOSCIUTO
    }
}

/** Copia un testo in UTF-8, da come era scritto: un «è» di un vecchio file di Windows resta un «è». → quante lettere. */
internal fun inUtf8(apri: () -> InputStream, a: () -> OutputStream): Long {
    val inizio = apri().use { it.readNBytesA(4) }
    val possibili = when {
        inizio.size >= 2 && inizio[0] == 0xFF.toByte() && inizio[1] == 0xFE.toByte() || inizio.size >= 2 && inizio[0] == 0xFE.toByte() && inizio[1] == 0xFF.toByte() -> listOf(Charsets.UTF_16)
        else -> listOf(Charsets.UTF_8, Charset.forName("windows-1252"))
    }
    for ((i, come) in possibili.withIndex()) {
        try {
            return copia(apri, a, come, severo = i < possibili.lastIndex)
        } catch (_: CharacterCodingException) {
            // Non era scritto così: si prova il modo dopo.
        }
    }
    error("L'ultimo modo non rifiuta niente")
}

private fun copia(apri: () -> InputStream, a: () -> OutputStream, come: Charset, severo: Boolean): Long {
    val azione = if (severo) java.nio.charset.CodingErrorAction.REPORT else java.nio.charset.CodingErrorAction.REPLACE
    val lettore = come.newDecoder().onMalformedInput(azione).onUnmappableCharacter(azione)
    var lettere = 0L
    apri().reader(lettore).use { da ->
        a().writer(Charsets.UTF_8).use { scrivi ->
            val pezzo = CharArray(32_768)
            while (true) {
                val n = da.read(pezzo)
                if (n < 0) break
                // Il segno invisibile con cui comincia qualche file di Windows non è testo.
                val salta = if (lettere == 0L && n > 0 && pezzo[0] == '\uFEFF') 1 else 0
                scrivi.write(pezzo, salta, n - salta)
                lettere += n
            }
        }
    }
    return lettere
}

/** `readNBytes` c'è solo da Android 13. */
internal fun InputStream.readNBytesA(quanti: Int): ByteArray {
    val byte = ByteArray(quanti)
    var letti = 0
    while (letti < quanti) {
        val n = read(byte, letti, quanti - letti)
        if (n < 0) break
        letti += n
    }
    return byte.copyOf(letti)
}
