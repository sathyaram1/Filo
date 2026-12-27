package red.filo.app.aree.condividere

import java.io.File
import java.io.InputStreamReader
import java.io.RandomAccessFile
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

/** Copia un testo in UTF-8, comunque fosse scritto: la «è» di un vecchio file di Windows resta una «è». */
internal fun inUtf8(da: File, a: File) {
    val inizio = da.inputStream().use { it.primi(2) }.map { it.toInt() and 0xFF }
    if (inizio == listOf(0xFF, 0xFE) || inizio == listOf(0xFE, 0xFF)) return copia(da, a, Charsets.UTF_16, severo = false)
    try {
        copia(da, a, Charsets.UTF_8, severo = true)
    } catch (_: CharacterCodingException) {
        copia(da, a, Charset.forName("windows-1252"), severo = false)
    }
}

private fun copia(da: File, a: File, come: Charset, severo: Boolean) {
    val azione = if (severo) CodingErrorAction.REPORT else CodingErrorAction.REPLACE
    InputStreamReader(da.inputStream(), come.newDecoder().onMalformedInput(azione).onUnmappableCharacter(azione)).use { leggi ->
        a.outputStream().bufferedWriter().use { scrivi ->
            val pezzo = CharArray(32_768)
            var primo = true
            while (true) {
                val n = leggi.read(pezzo)
                if (n < 0) break
                // Il segno invisibile con cui comincia qualche file di Windows non è testo.
                val salta = if (primo && n > 0 && pezzo[0] == '\uFEFF') 1 else 0
                primo = false
                scrivi.write(pezzo, salta, n - salta)
            }
        }
    }
}

/** Le pagine di un file di testo in UTF-8, di circa [LETTERE_PER_PAGINA] lettere: le stesse per chi legge e per il modello. */
internal class PagineDiTesto(private val file: File) {
    /** Dove comincia ognuna, in byte; in fondo, dove finisce il file. */
    private val inizi = buildList {
        add(0L)
        var qui = 0L
        var lettere = 0
        file.inputStream().buffered(65_536).use { da ->
            while (true) {
                val b = da.read()
                if (b < 0) break
                // Una lettera fuori dall'ASCII sono più byte: si divide solo dove ne comincia una.
                if (b and 0xC0 != 0x80 && lettere >= LETTERE_PER_PAGINA + SENZA_SPAZI) { add(qui); lettere = 0 }
                qui++
                if (b and 0xC0 != 0x80) lettere++
                if (lettere >= LETTERE_PER_PAGINA && (b == ' '.code || b == '\n'.code)) { add(qui); lettere = 0 }
            }
        }
        if (last() != qui || size == 1) add(qui)
    }

    val quante get() = inizi.size - 1

    /** Contate da 1. */
    fun testo(pagine: IntRange): String {
        val da = inizi[pagine.first - 1]
        val byte = ByteArray((inizi[pagine.last.coerceAtMost(quante)] - da).toInt())
        RandomAccessFile(file, "r").use { it.seek(da); it.readFully(byte) }
        return String(byte, Charsets.UTF_8)
    }

    private companion object {
        /** Oltre tante lettere senza uno spazio si taglia dove si è. */
        const val SENZA_SPAZI = 200
    }
}
