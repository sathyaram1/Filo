package red.filo.app.aree.file

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.util.zip.ZipInputStream
import red.filo.app.comune.Freno

// Le prime righe di un documento, per trovarlo da ciò che c'è scritto. Tutto qui dentro: niente modello e niente rete.

/** Una pagina scarsa: lì stanno l'intestazione, l'oggetto e l'argomento. */
internal const val LETTERE = 2_000

/** Oltre, leggerlo riempirebbe la memoria di un telefono modesto: si trova da nome, data e cartella. */
private const val PDF_PIU_GRANDE = 24L shl 20
private const val BYTE_DI_TESTO = 64 * 1024
private const val BYTE_DI_UN_PACCO = 64L shl 20
private const val BYTE_DI_UNA_PARTE = 512 * 1024

private val DI_WINDOWS: Charset = Charset.forName("windows-1252")

/** Dove stanno le parole in un documento che è un archivio di pezzi. */
private val PARTI = mapOf(
    "docx" to Regex("word/document\\.xml"), "odt" to Regex("content\\.xml"), "ods" to Regex("content\\.xml"), "odp" to Regex("content\\.xml"),
    "xlsx" to Regex("xl/sharedStrings\\.xml"), "pptx" to Regex("ppt/slides/slide1\\.xml"), "epub" to Regex(".*\\.x?html"),
)
private val DI_TESTO = setOf("txt", "md", "csv", "tsv", "log", "json", "xml", "ics", "vcf", "srt", "tex")

internal fun estensione(nome: String) = nome.substringAfterLast('.', "").lowercase()

/** Se vale la pena aprirlo: di un'app installabile o di un archivio le prime righe non dicono niente. */
internal fun siLegge(nome: String, tipo: String, dimensione: Long): Boolean = when (val e = estensione(nome)) {
    "pdf" -> dimensione <= PDF_PIU_GRANDE
    "rtf", "html", "htm" -> true
    else -> e in DI_TESTO || e in PARTI || tipo == "text/plain" || (tipo == "application/pdf" && dimensione <= PDF_PIU_GRANDE)
}

/** Nullo se non c'è niente da leggere. Lancia se il file è rovinato, o se [freno] lo ferma a metà. */
internal fun primeRighe(nome: String, tipo: String, da: InputStream, freno: Freno = Freno()): String? {
    val e = estensione(nome)
    val testo = when {
        e == "pdf" || tipo == "application/pdf" -> testoDelPdf(da.finoA(PDF_PIU_GRANDE.toInt(), freno), LETTERE, freno)
        e in PARTI -> dalPacco(da, PARTI.getValue(e), freno)
        e == "rtf" -> daRtf(String(da.finoA(BYTE_DI_UNA_PARTE, freno), Charsets.ISO_8859_1), freno)
        e == "html" || e == "htm" || e == "xml" -> senzaSegni(lettere(da.finoA(BYTE_DI_UNA_PARTE, freno)), freno)
        else -> lettere(da.finoA(BYTE_DI_TESTO, freno))
    }
    return testo?.replace(SPAZI, " ")?.trim()?.take(LETTERE)?.takeIf { t -> t.count { it.isLetterOrDigit() } >= 3 }
}

private val SPAZI = Regex("[\\s\\u0000-\\u001f\\u00a0]+")

private fun InputStream.finoA(massimo: Int, freno: Freno): ByteArray {
    val fuori = ByteArrayOutputStream()
    val pezzo = ByteArray(65_536)
    while (fuori.size() < massimo) {
        val n = read(pezzo, 0, minOf(pezzo.size, massimo - fuori.size()))
        if (n < 0) break
        freno.passo(n)
        fuori.write(pezzo, 0, n)
    }
    return fuori.toByteArray()
}

/** Tagliato a metà di una lettera un testo in UTF-8 non sembrerebbe più tale: gli ultimi byte si lasciano indietro. */
private fun lettere(byte: ByteArray): String {
    if (byte.size > 1 && ((byte[0].toInt() == -1 && byte[1].toInt() == -2) || (byte[0].toInt() == -2 && byte[1].toInt() == -1))) return String(byte, Charsets.UTF_16)
    val intero = if (byte.size < BYTE_DI_TESTO) byte.size else (byte.size - 1 downTo byte.size - 4).first { it == byte.size - 4 || (byte[it].toInt() and 0xC0) != 0x80 }
    return try {
        Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(byte, 0, intero)).toString().removePrefix("\uFEFF")
    } catch (_: CharacterCodingException) {
        String(byte, DI_WINDOWS)
    }
}

/** I pezzi si leggono in fila: un archivio fatto per gonfiarsi senza fine si lascia a metà. */
private fun dalPacco(da: InputStream, quale: Regex, freno: Freno): String? = ZipInputStream(da).use { pacco ->
    var letti = 0L
    val salta = ByteArray(65_536)
    while (true) {
        freno.passo(1024)
        val pezzo = pacco.nextEntry ?: return null
        if (quale.matches(pezzo.name)) senzaSegni(String(pacco.finoA(BYTE_DI_UNA_PARTE, freno), Charsets.UTF_8), freno).takeIf { it.isNotBlank() }?.let { return it }
        while (true) {
            val n = pacco.read(salta)
            if (n < 0) break
            freno.passo(n)
            letti += n
            if (letti > BYTE_DI_UN_PACCO) return null
        }
    }
    @Suppress("UNREACHABLE_CODE")
    null
}

// Si provano solo su qualche lettera, dove comincia un segno: passate su tutto un testo rileggerebbero fino in fondo a ogni «<».
private const val QUANTO_BASTA = 32
private val NON_SI_LEGGE = Regex("(script|style|head)\\b.*", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE))
private val DENTRO_LA_PAROLA = Regex("/?(?:w:(?!p\\b|tab|br).*|a:(?!p\\b|br).*|text:span.*|b|i|u|em|strong|span.*)", RegexOption.DOT_MATCHES_ALL)
private val CIFRATA = Regex("&(#x?[0-9a-fA-F]+|[a-zA-Z]+);.*", RegexOption.DOT_MATCHES_ALL)
private val LETTERE_DETTE = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ", "agrave" to "à", "egrave" to "è", "eacute" to "é", "igrave" to "ì", "ograve" to "ò", "ugrave" to "ù", "euro" to "€", "rsquo" to "’")

/** Dove torna [cosa]: si cerca di nuovo solo quando la si è passata, così in tutto il testo si legge una volta sola. */
private class Prossimo(private val testo: String, private val cosa: String) {
    private var dove = -1

    /** Nullo se da [i] in poi non c'è più. */
    fun da(i: Int): Int? {
        if (dove < i) dove = testo.indexOf(cosa, i, ignoreCase = true).let { if (it < 0) Int.MAX_VALUE else it }
        return dove.takeIf { it != Int.MAX_VALUE }
    }
}

/** Un documento di Word spezza le parole fra un segno e l'altro: quelli dentro una riga se ne vanno senza lasciare uno spazio. */
private fun senzaSegni(testo: String, freno: Freno): String {
    val sb = StringBuilder()
    val fineDelSegno = Prossimo(testo, ">")
    val fineDelBlocco = HashMap<String, Prossimo>()
    var lettere = 0
    var i = 0
    while (i < testo.length && lettere < LETTERE) {
        freno.passo()
        val c = testo[i]
        if (c == '<') {
            val fine = fineDelSegno.da(i)
            val testa = testo.substring(i + 1, minOf(fine ?: testo.length, i + QUANTO_BASTA, testo.length))
            val blocco = NON_SI_LEGGE.matchEntire(testa)?.let { "</${it.groupValues[1].lowercase()}>" }
            val oltre = blocco?.let { b -> fineDelBlocco.getOrPut(b) { Prossimo(testo, b) }.da(i)?.plus(b.length) } ?: fine?.plus(1)
            if (oltre != null) {
                if (!DENTRO_LA_PAROLA.matches(testa)) sb.append(' ')
                i = oltre
                continue
            }
        }
        val detta = if (c == '&') CIFRATA.matchEntire(testo.substring(i, minOf(i + QUANTO_BASTA, testo.length)))?.groupValues?.get(1) else null
        if (detta != null) sb.append(decifra(detta)) else sb.append(c)
        if (!c.isWhitespace()) lettere++
        i += if (detta != null) detta.length + 2 else 1
    }
    return sb.toString()
}

private fun decifra(detta: String): String {
    val codice = if (detta[0] != '#') null else if (detta[1] == 'x') detta.drop(2).toIntOrNull(16) else detta.drop(1).toIntOrNull()
    return if (codice != null && codice in 1..0x10FFFF) String(Character.toChars(codice)) else LETTERE_DETTE[detta] ?: " "
}

private val GRUPPI_MUTI = listOf("fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "footer", "generator", "themedata")
private val COMANDO = Regex("\\\\(?:u(-?\\d+) ?(?:\\\\'[0-9a-fA-F]{2}|\\?)?|'([0-9a-fA-F]{2})|([a-zA-Z]+)-?\\d* ?|([^a-zA-Z]))")

private fun daRtf(testo: String, freno: Freno): String {
    val sb = StringBuilder()
    // Uno per tutto il testo: a ognuno nuovo Android ricopia il testo intero.
    val comando = COMANDO.toPattern().matcher(testo)
    var i = 0
    var aperte = 0
    var muto = -1
    while (i < testo.length && sb.length < LETTERE * 2) {
        freno.passo()
        when (val c = testo[i]) {
            '{' -> {
                aperte++
                val dopo = testo.substring(i + 1, minOf(i + 16, testo.length))
                if (muto < 0 && (dopo.startsWith("\\*") || GRUPPI_MUTI.any { dopo.startsWith("\\$it") })) muto = aperte
                i++
            }
            '}' -> { if (aperte == muto) muto = -1; aperte--; i++ }
            '\\' -> {
                if (!comando.find(i) || comando.start() != i) { i++; continue }
                i = comando.end()
                if (muto >= 0) continue
                val (unicode, byte, parola, segno) = List(4) { comando.group(it + 1).orEmpty() }
                when {
                    unicode.isNotEmpty() -> sb.append(unicode.toIntOrNull()?.toChar() ?: ' ')
                    byte.isNotEmpty() -> sb.append(String(byteArrayOf(byte.toInt(16).toByte()), DI_WINDOWS))
                    parola in setOf("par", "line", "tab", "cell", "row") -> sb.append(' ')
                    segno in listOf("\\", "{", "}") -> sb.append(segno)
                    segno == "~" -> sb.append(' ')
                }
            }
            else -> { if (muto < 0 && c != '\r' && c != '\n') sb.append(c); i++ }
        }
    }
    return sb.toString()
}
