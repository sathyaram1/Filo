package red.filo.app.aree.condividere

import java.io.File
import java.io.InputStreamReader
import java.io.PushbackReader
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

/** Un RTF arriva come un testo («text/rtf»): se ne tengono le parole, senza i caratteri, i colori e le figure. */
internal fun rtfInTesto(da: File, a: File) = da.inputStream().buffered().use { grezzo ->
    val leggi = PushbackReader(InputStreamReader(grezzo, Charsets.ISO_8859_1))
    var alfabeto = Charset.forName("windows-1252")
    // Per ogni graffa aperta: se si salta, e quante lettere seguono un \u per chi non lo capisce.
    val fuori = ArrayDeque<Pair<Boolean, Int>>()
    var salta = false
    var ripieghi = 1
    var daSaltare = 0
    a.outputStream().bufferedWriter().use { scrivi ->
        fun metti(testo: String) = when {
            salta -> Unit
            daSaltare > 0 -> daSaltare--
            else -> scrivi.write(testo)
        }
        while (true) {
            val c = leggi.read()
            if (c < 0) break
            when (c.toChar()) {
                // Un documento vero ne apre poche decine: di più è fatto apposta per riempire la memoria.
                '{' -> if (fuori.size < 10_000) fuori.addLast(salta to ripieghi) else throw NonPreso(ROVINATO)
                '}' -> { fuori.removeLastOrNull()?.let { (s, r) -> salta = s; ripieghi = r }; daSaltare = 0 }
                '\r', '\n' -> Unit
                '\\' -> {
                    val segno = leggi.read()
                    if (segno < 0) break
                    if (!segno.toChar().isAsciiLetter()) {
                        when (segno.toChar()) {
                            '\'' -> "${leggi.read().toChar()}${leggi.read().toChar()}".toIntOrNull(16)?.let { metti(String(byteArrayOf(it.toByte()), alfabeto)) }
                            '*' -> salta = true
                            '~' -> metti(" ")
                            '\r', '\n' -> metti("\n")
                            '\\', '{', '}' -> metti(segno.toChar().toString())
                            else -> Unit
                        }
                        continue
                    }
                    val parola = StringBuilder().append(segno.toChar())
                    var dopo = leggi.read()
                    while (dopo >= 0 && dopo.toChar().isAsciiLetter()) { if (parola.length < LUNGA) parola.append(dopo.toChar()); dopo = leggi.read() }
                    val numero = StringBuilder()
                    while (dopo >= 0 && (dopo.toChar() in '0'..'9' || dopo == '-'.code && numero.isEmpty())) { if (numero.length < LUNGA) numero.append(dopo.toChar()); dopo = leggi.read() }
                    if (dopo >= 0 && dopo != ' '.code) leggi.unread(dopo)
                    val n = numero.toString().toIntOrNull()
                    when (parola.toString()) {
                        "par", "line", "sect", "page", "row" -> metti("\n")
                        "tab", "cell" -> metti("\t")
                        "u" -> if (n != null) { metti((n and 0xFFFF).toChar().toString()); if (!salta) daSaltare = ripieghi }
                        "uc" -> ripieghi = n ?: 1
                        "ansicpg" -> alfabeto = runCatching { Charset.forName("windows-$n") }.getOrDefault(alfabeto)
                        // Quanti byte saltare lo dice il file, e può dirne più di quanti ne ha: alla fine ci si ferma.
                        "bin" -> leggi.skip((n ?: 0).toLong().coerceAtLeast(0))
                        in SEGNI_RTF -> metti(SEGNI_RTF.getValue(parola.toString()))
                        in SENZA_PAROLE -> salta = true
                    }
                }
                else -> metti(c.toChar().toString())
            }
        }
    }
}

/** Una parola di comando ha al più 32 lettere. */
private const val LUNGA = 40

private fun Char.isAsciiLetter() = this in 'a'..'z' || this in 'A'..'Z'
private val SEGNI_RTF = mapOf("emdash" to "—", "endash" to "–", "bullet" to "•", "lquote" to "‘", "rquote" to "’", "ldblquote" to "“", "rdblquote" to "”")
private val SENZA_PAROLE = setOf("fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "listtable")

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
