package red.filo.app.aree.condividere

import java.io.InputStream

/** Cosa c'è davvero in un file. Il tipo che l'altra app dichiara a volte è sbagliato, e in un gruppo misto non dice niente. */
internal enum class Tipo {
    PDF, FOTO,

    /** Com'è uscita dal sensore (DNG), o un TIFF qualunque: cominciano uguali, e solo la prima Android la apre. */
    FOTO_GREZZA,
    TESTO, RTF, VIDEO, AUDIO, ARCHIVIO, DOCUMENTO, VUOTO, SCONOSCIUTO;

    /** Perché non lo si prende. Nulla se Filo lo sa leggere. */
    val frase: String?
        get() = when (this) {
            PDF, FOTO, FOTO_GREZZA, TESTO, RTF -> null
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
        comincia("BM") && inizio.size > 26 && (6..9).all { inizio[it].toInt() == 0 } -> Tipo.FOTO
        comincia("II*\u0000", "MM\u0000*") -> Tipo.FOTO_GREZZA
        comincia("RIFF") -> when (latino.drop(8).take(4)) { "WEBP" -> Tipo.FOTO; "WAVE" -> Tipo.AUDIO; else -> Tipo.VIDEO }
        latino.startsWith("ftyp", 4) -> when (latino.drop(8).take(4)) {
            "heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1", "avif", "avis" -> Tipo.FOTO
            "M4A ", "M4B " -> Tipo.AUDIO
            else -> Tipo.VIDEO
        }
        comincia("\u001A\u0045\u00DF\u00A3", "\u0000\u0000\u0001\u00BA", "\u0000\u0000\u0001\u00B3", "FLV\u0001") -> Tipo.VIDEO
        comincia("ID3", "OggS", "fLaC", "#!AMR", "\u00FF\u00FB", "\u00FF\u00F3", "\u00FF\u00F2", "\u00FF\u00F1", "\u00FF\u00F9") -> Tipo.AUDIO
        // Un documento di Word, di Excel o di LibreOffice è un archivio con dentro questi nomi.
        comincia("PK\u0003\u0004") -> if (NOMI_DI_DOCUMENTI.any { it in latino.take(256) }) Tipo.DOCUMENTO else Tipo.ARCHIVIO
        comincia("\u00D0\u00CF\u0011\u00E0") -> Tipo.DOCUMENTO
        comincia("{\\rtf") -> Tipo.RTF
        comincia("\u001F\u008B", "7z\u00BC\u00AF", "Rar!", "BZh", "\u00FD7zXZ", "PK\u0005\u0006") -> Tipo.ARCHIVIO
        comincia("\u00FF\u00FE", "\u00FE\u00FF") -> Tipo.TESTO
        // Un testo non ha segni di controllo, a parte gli a capo e le tabulazioni.
        inizio.none { it in 0..8 || it in 14..26 } -> Tipo.TESTO
        else -> Tipo.SCONOSCIUTO
    }
}

private val NOMI_DI_DOCUMENTI = listOf("[Content_Types].xml", "word/", "xl/", "ppt/", "mimetype")

/** `readNBytes` c'è solo da Android 13. */
internal fun InputStream.primi(quanti: Int): ByteArray {
    val byte = ByteArray(quanti)
    var letti = 0
    while (letti < quanti) {
        val n = read(byte, letti, quanti - letti)
        if (n < 0) break
        letti += n
    }
    return byte.copyOf(letti)
}
