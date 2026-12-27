package red.filo.app.aree.file

import java.nio.ByteBuffer
import java.nio.charset.Charset
import kotlin.math.abs
import red.filo.app.comune.DocumentoPdf
import red.filo.app.comune.Flusso
import red.filo.app.comune.Grezzo
import red.filo.app.comune.LettorePdf
import red.filo.app.comune.Nome
import red.filo.app.comune.PdfIncomprensibile

// Le parole delle prime pagine di un PDF, quanto basta per ritrovarlo: Android fino alla 15 le pagine le disegna e basta.
// Ciò che non si capisce si salta. Un testo a metà serve lo stesso, uno sbagliato no.

private const val PAGINE = 5
private const val MODULI_ANNIDATI = 3

/** Nullo se non c'è testo: è protetto, è una scansione, o ha caratteri che non dicono che lettere sono. */
internal fun testoDelPdf(byte: ByteArray, lettere: Int, freno: Freno): String? {
    val pdf = DocumentoPdf(ByteBuffer.wrap(byte), freno)
    if (pdf.protetto) return null
    val fuori = Scritto(lettere)
    val caratteri = IdentityHashMap<Any, Carattere>()
    for ((pagina, risorse) in primePagine(pdf)) {
        if (fuori.pieno) break
        val contenuti = pdf.leggi(pagina["Contents"]).let { if (it is List<*>) it else listOf(pagina["Contents"]) }
        val pezzi = contenuti.mapNotNull { cosa -> (pdf.leggi(cosa) as? Flusso)?.let { f -> runCatching { pdf.sciolto(f) }.getOrNull() } }
        val tutto = java.io.ByteArrayOutputStream().also { o -> pezzi.forEach { o.write(it); o.write('\n'.code) } }.toByteArray()
        Pagina(pdf, fuori, caratteri).leggi(tutto, risorse, 0)
        fuori.aCapo()
    }
    return fuori.testo()
}

private fun primePagine(pdf: DocumentoPdf): List<Pair<Map<String, Any>, Map<String, Any>>> {
    val trovate = mutableListOf<Pair<Map<String, Any>, Map<String, Any>>>()
    // Una volta sola ciascuno: un elenco che rimanda a sé stesso due volte raddoppierebbe a ogni piano.
    val visti = Collections.newSetFromMap(IdentityHashMap<Any, Boolean>())
    fun entra(nodo: Map<String, Any>, sopra: Map<String, Any>, profondo: Int) {
        pdf.freno.passo()
        if (trovate.size >= PAGINE || profondo > 40 || !visti.add(nodo)) return
        val risorse = pdf.voci(nodo["Resources"]) ?: sopra
        val figli = pdf.leggi(nodo["Kids"]) as? List<*>
        if (figli == null) { trovate += nodo to risorse; return }
        for (figlio in figli) { pdf.freno.passo(); pdf.voci(figlio)?.let { entra(it, risorse, profondo + 1) } }
    }
    pdf.voci(pdf.catalogo["Pages"])?.let { entra(it, emptyMap(), 0) }
    return trovate
}

private class Scritto(private val massimo: Int) {
    private val sb = StringBuilder()
    val pieno get() = sb.length >= massimo

    /** Falso quando non ce ne stanno più. */
    fun metti(testo: String): Boolean {
        for (c in testo) if (pieno) return false else sb.append(if (c < ' ') ' ' else c)
        return true
    }
    fun spazio() { if (sb.isNotEmpty() && !sb.last().isWhitespace()) sb.append(' ') }
    fun aCapo() { if (sb.isNotEmpty() && sb.last() != '\n') sb.append('\n') }
    fun testo() = sb.toString().take(massimo)
}

/** Passa in fila i comandi scritti qui, ognuno con ciò che gli sta davanti: al massimo [quanti] dati. */
private inline fun LettorePdf.comandi(quanti: Int, fai: (String, List<Any>) -> Unit) {
    val dati = ArrayList<Any>()
    while (true) {
        saltaSpazi()
        if (finito) return
        val prima = qui
        val cosa = try {
            oggetto()
        } catch (_: PdfIncomprensibile) {
            qui = maxOf(qui, prima + 1)
            continue
        }
        val parola = (cosa as? Grezzo)?.takeIf { it.byte[0].toInt().toChar().let { c -> c.isLetter() || c == '\'' || c == '"' } }?.let { String(it.byte, Charsets.ISO_8859_1) }
        if (parola == null) { if (dati.size < quanti) dati += cosa; continue }
        fai(parola, dati)
        dati.clear()
    }
}

/** Legge i comandi di una pagina e scrive le lettere nell'ordine in cui le disegna. */
private class Pagina(private val pdf: DocumentoPdf, private val fuori: Scritto, private val caratteri: IdentityHashMap<Any, Carattere>) {
    /** Riletto, un modulo ridirebbe le stesse parole. */
    private val letti = HashSet<Flusso>()

    // Dov'è cominciata la riga e quanto si è già scritto da lì: dal vuoto fra due pezzi si capisce se c'è uno spazio.
    private var x = 0.0
    private var y = 0.0
    private var largo = 0.0
    private var scalaX = 1.0
    private var scalaY = 1.0
    private var fineX = 0.0
    private var fineY = 0.0
    private var corpo = 1.0
    private var interlinea = 0.0
    private var carattere: Carattere? = null

    fun leggi(comandi: ByteArray, risorse: Map<String, Any>, annidato: Int) {
        val l = LettorePdf(ByteBuffer.wrap(comandi))
        val dati = ArrayList<Any>()
        while (!fuori.pieno) {
            l.saltaSpazi()
            if (l.qui >= comandi.size) return
            val qui = l.qui
            val cosa = try {
                l.oggetto()
            } catch (_: PdfIncomprensibile) {
                l.qui = maxOf(l.qui, qui + 1)
                continue
            }
            val parola = (cosa as? Grezzo)?.takeIf { it.byte[0].toInt().toChar().let { c -> c.isLetter() || c == '\'' || c == '"' } }?.let { String(it.byte, Charsets.ISO_8859_1) }
            if (parola == null) {
                if (dati.size < 64) dati += cosa
                continue
            }
            when (parola) {
                "ID" -> l.qui = fineImmagine(comandi, l.qui)
                "Do" -> if (annidato < MODULI_ANNIDATI) modulo(dati.lastOrNull(), risorse, annidato)
                else -> comando(parola, dati, risorse)
            }
            dati.clear()
        }
    }

    private fun numero(cosa: Any?) = (cosa as? Grezzo)?.let { String(it.byte, Charsets.ISO_8859_1).toDoubleOrNull() } ?: 0.0

    private fun comando(parola: String, dati: List<Any>, risorse: Map<String, Any>) {
        fun n(daFondo: Int) = numero(dati.getOrNull(dati.size - daFondo))
        when (parola) {
            "BT" -> { x = 0.0; y = 0.0; largo = 0.0; scalaX = 1.0; scalaY = 1.0 }
            "Tf" -> { corpo = n(1).takeIf { it != 0.0 } ?: 1.0; carattere = carattere((dati.getOrNull(dati.size - 2) as? Nome)?.nome, risorse) }
            "TL" -> interlinea = n(1)
            "Td" -> sposta(n(2), n(1))
            "TD" -> { interlinea = -n(1); sposta(n(2), n(1)) }
            "T*" -> sposta(0.0, -interlinea)
            "Tm" -> {
                scalaX = n(6).takeIf { it != 0.0 } ?: n(5).takeIf { it != 0.0 } ?: 1.0
                scalaY = n(3).takeIf { it != 0.0 } ?: scalaX
                x = n(2); y = n(1); largo = 0.0
            }
            "Tj" -> scrivi(dati.lastOrNull())
            "'", "\"" -> { sposta(0.0, -interlinea); scrivi(dati.lastOrNull()) }
            "TJ" -> (dati.lastOrNull() as? List<*>)?.forEach { pezzo ->
                val spinta = (pezzo as? Grezzo)?.takeIf { it.byte[0] != '('.code.toByte() && it.byte[0] != '<'.code.toByte() }?.let(::numero)
                if (spinta != null) largo -= spinta / 1000 * corpo else scrivi(pezzo)
            }
        }
    }

    private fun sposta(dx: Double, dy: Double) {
        x += dx * scalaX
        y += dy * scalaY
        largo = 0.0
    }

    private fun scrivi(cosa: Any?) {
        val byte = (cosa as? Grezzo)?.let(::stringa) ?: return
        val c = carattere ?: return
        val qui = x + largo * scalaX
        val alto = abs(corpo * scalaY).coerceAtLeast(0.001)
        val lato = abs(corpo * scalaX).coerceAtLeast(0.001)
        when {
            abs(y - fineY) > alto * 0.3 -> fuori.aCapo()
            qui - fineX > lato * 0.16 || qui - fineX < -lato -> fuori.spazio()
        }
        fuori.metti(c.lettere(byte))
        largo += c.larghezza(byte) * corpo
        fineX = x + largo * scalaX
        fineY = y
    }

    private fun carattere(nome: String?, risorse: Map<String, Any>): Carattere? {
        val quale = pdf.voci(risorse["Font"])?.get(nome ?: return null) ?: return null
        val voci = pdf.voci(quale) ?: return null
        return caratteri.getOrPut(voci) { Carattere(pdf, voci) }
    }

    private fun modulo(nome: Any?, risorse: Map<String, Any>, annidato: Int) {
        val flusso = pdf.voci(risorse["XObject"])?.get((nome as? Nome)?.nome)?.let(pdf::leggi) as? Flusso ?: return
        if ((flusso.voci["Subtype"] as? Nome)?.nome != "Form") return
        val dentro = runCatching { pdf.sciolto(flusso) }.getOrNull() ?: return
        leggi(dentro, pdf.voci(flusso.voci["Resources"]) ?: risorse, annidato + 1)
    }

    /** Un'immagine scritta in mezzo ai comandi: i suoi byte non sono parole. */
    private fun fineImmagine(byte: ByteArray, da: Int): Int {
        fun bianco(i: Int) = i !in byte.indices || byte[i].toInt() in listOf(0, 9, 10, 13, 32)
        var i = da
        while (i < byte.size - 1 && !(byte[i] == 'E'.code.toByte() && byte[i + 1] == 'I'.code.toByte() && bianco(i - 1) && bianco(i + 2))) i++
        return i + 2
    }
}

/** I byte di «(…)» o di «<…>». */
private fun stringa(scritta: Grezzo): ByteArray? {
    val b = scritta.byte
    if (b.isEmpty()) return null
    if (b[0] == '<'.code.toByte()) return esadecimale(String(b, Charsets.ISO_8859_1))
    if (b[0] != '('.code.toByte()) return null
    val fuori = java.io.ByteArrayOutputStream(b.size)
    var i = 1
    while (i < b.size - 1) {
        val c = b[i++].toInt() and 0xFF
        if (c != '\\'.code) { fuori.write(c); continue }
        when (val dopo = (b[i++].toInt() and 0xFF).toChar()) {
            'n' -> fuori.write(10)
            'r' -> fuori.write(13)
            't' -> fuori.write(9)
            'b', 'f' -> Unit
            '\r' -> if (i < b.size && b[i].toInt() == 10) i++
            '\n' -> Unit
            in '0'..'7' -> {
                var valore = dopo - '0'
                repeat(2) { if (i < b.size - 1 && b[i].toInt().toChar() in '0'..'7') valore = valore * 8 + (b[i++].toInt().toChar() - '0') }
                fuori.write(valore)
            }
            else -> fuori.write(dopo.code)
        }
    }
    return fuori.toByteArray()
}

private fun esadecimale(testo: String): ByteArray {
    val cifre = testo.filter { it.isDigit() || it in 'a'..'f' || it in 'A'..'F' }.let { if (it.length % 2 == 1) it + "0" else it }
    return ByteArray(cifre.length / 2) { cifre.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}

/** Da byte a lettere, e quanto sono larghi (1 = il corpo). */
private class Carattere(pdf: DocumentoPdf, voci: Map<String, Any>) {
    private val composto = (pdf.leggi(voci["Subtype"]) as? Nome)?.nome == "Type0"
    private val tradotte = (pdf.leggi(voci["ToUnicode"]) as? Flusso)?.let { f -> runCatching { traduzioni(String(pdf.sciolto(f), Charsets.ISO_8859_1)) }.getOrNull() }.orEmpty()
    private val scritte: Array<String?>? = if (composto) null else alfabeto(pdf, voci)
    private val larghezze = HashMap<Int, Double>()
    private val senza: Double

    init {
        fun numero(cosa: Any?) = (pdf.leggi(cosa) as? Grezzo)?.let { String(it.byte, Charsets.ISO_8859_1).toDoubleOrNull() }
        if (composto) {
            val figlio = (pdf.leggi(voci["DescendantFonts"]) as? List<*>)?.firstOrNull()?.let(pdf::voci).orEmpty()
            senza = (numero(figlio["DW"]) ?: 1000.0) / 1000
            val w = (pdf.leggi(figlio["W"]) as? List<*>).orEmpty()
            var i = 0
            while (i + 1 < w.size) {
                val primo = numero(w[i])?.toInt() ?: break
                val elenco = pdf.leggi(w[i + 1]) as? List<*>
                if (elenco != null) {
                    elenco.forEachIndexed { j, quanto -> numero(quanto)?.let { larghezze[primo + j] = it / 1000 } }
                    i += 2
                } else {
                    val ultimo = numero(w[i + 1])?.toInt() ?: break
                    val quanto = numero(w.getOrNull(i + 2)) ?: break
                    for (codice in primo..minOf(ultimo, primo + 65_535)) larghezze[codice] = quanto / 1000
                    i += 3
                }
            }
        } else {
            // Un carattere disegnato lettera per lettera, come quelli dei PDF che fa Android, ha un'unità di misura sua.
            val unita = (pdf.leggi(voci["FontMatrix"]) as? List<*>)?.firstOrNull()?.let(::numero)?.let(::abs)?.takeIf { it > 0 } ?: 0.001
            senza = numero(pdf.voci(voci["FontDescriptor"])?.get("MissingWidth"))?.takeIf { it > 0 }?.times(unita) ?: 0.5
            val primo = numero(voci["FirstChar"])?.toInt() ?: 0
            (pdf.leggi(voci["Widths"]) as? List<*>)?.forEachIndexed { j, quanto -> numero(quanto)?.let { larghezze[primo + j] = it * unita } }
        }
    }

    private inline fun ognuno(byte: ByteArray, fai: (Int) -> Unit) {
        if (composto) for (i in 0 until byte.size - 1 step 2) fai((byte[i].toInt() and 0xFF shl 8) or (byte[i + 1].toInt() and 0xFF))
        else for (b in byte) fai(b.toInt() and 0xFF)
    }

    fun lettere(byte: ByteArray) = buildString { ognuno(byte) { codice -> (tradotte[codice] ?: scritte?.get(codice))?.let { t -> t.forEach { append(if (it < ' ') ' ' else it) } } } }

    fun larghezza(byte: ByteArray): Double {
        var tutto = 0.0
        ognuno(byte) { tutto += larghezze[it] ?: senza }
        return tutto
    }
}

private val COPPIE = Regex("beginbfchar(.*?)endbfchar", RegexOption.DOT_MATCHES_ALL)
private val FILE = Regex("beginbfrange(.*?)endbfrange", RegexOption.DOT_MATCHES_ALL)
private val COPPIA = Regex("<([0-9A-Fa-f\\s]*)>\\s*<([0-9A-Fa-f\\s]*)>")
private val FILA = Regex("<([0-9A-Fa-f\\s]*)>\\s*<([0-9A-Fa-f\\s]*)>\\s*(?:<([0-9A-Fa-f\\s]*)>|\\[([^\\]]*)\\])")
private val UNA = Regex("<([0-9A-Fa-f\\s]*)>")

/** La tabella che il PDF porta con sé per farsi copiare: da codice a lettere. */
private fun traduzioni(mappa: String): Map<Int, String> {
    fun codice(cifre: String) = cifre.filterNot { it.isWhitespace() }.toIntOrNull(16)
    fun lettere(cifre: String) = String(esadecimale(cifre), Charsets.UTF_16BE)
    val tutte = HashMap<Int, String>()
    for (blocco in COPPIE.findAll(mappa)) for (c in COPPIA.findAll(blocco.groupValues[1])) codice(c.groupValues[1])?.let { tutte[it] = lettere(c.groupValues[2]) }
    for (blocco in FILE.findAll(mappa)) for (f in FILA.findAll(blocco.groupValues[1])) {
        val da = codice(f.groupValues[1]) ?: continue
        val a = minOf(codice(f.groupValues[2]) ?: continue, da + 65_535)
        val elenco = f.groupValues[4]
        if (elenco.isNotEmpty()) {
            UNA.findAll(elenco).forEachIndexed { i, una -> if (da + i <= a) tutte[da + i] = lettere(una.groupValues[1]) }
        } else {
            val prima = lettere(f.groupValues[3]).ifEmpty { continue }
            for (c in da..a) tutte[c] = prima.dropLast(1) + (prima.last() + (c - da))
        }
    }
    return tutte
}

/** Le lettere di un carattere semplice, un byte l'una: l'alfabeto di Windows o del Mac, con le differenze scritte per nome. */
private fun alfabeto(pdf: DocumentoPdf, voci: Map<String, Any>): Array<String?> {
    val scritto = pdf.leggi(voci["Encoding"])
    val base = (scritto as? Nome)?.nome ?: (pdf.voci(scritto)?.get("BaseEncoding") as? Nome)?.nome
    val di = runCatching { Charset.forName(if (base == "MacRomanEncoding") "x-MacRoman" else "windows-1252") }.getOrDefault(Charsets.ISO_8859_1)
    val tutte = Array<String?>(256) { if (it < 32) null else String(byteArrayOf(it.toByte()), di) }
    var qui = 0
    for (cosa in (pdf.leggi(pdf.voci(scritto)?.get("Differences")) as? List<*>).orEmpty()) {
        if (cosa is Nome) { if (qui in 0..255) tutte[qui] = lettera(cosa.nome); qui++ } else (cosa as? Grezzo)?.intero?.let { qui = it.toInt() }
    }
    return tutte
}

private val ACCENTI = mapOf("grave" to '\u0300', "acute" to '\u0301', "circumflex" to '\u0302', "tilde" to '\u0303', "dieresis" to '\u0308', "cedilla" to '\u0327')
private val NOMI = mapOf(
    "space" to " ", "zero" to "0", "one" to "1", "two" to "2", "three" to "3", "four" to "4", "five" to "5", "six" to "6", "seven" to "7", "eight" to "8", "nine" to "9",
    "period" to ".", "comma" to ",", "colon" to ":", "semicolon" to ";", "hyphen" to "-", "minus" to "-", "endash" to "–", "emdash" to "—", "slash" to "/", "parenleft" to "(", "parenright" to ")",
    "quoteright" to "’", "quoteleft" to "‘", "quotesingle" to "'", "quotedbl" to "\"", "quotedblleft" to "“", "quotedblright" to "”", "percent" to "%", "plus" to "+", "equal" to "=", "at" to "@",
    "Euro" to "€", "degree" to "°", "ampersand" to "&", "underscore" to "_", "exclam" to "!", "question" to "?", "fi" to "fi", "fl" to "fl", "ff" to "ff", "ffi" to "ffi", "ffl" to "ffl", "bullet" to "•",
)

/** «egrave» è «è», «uni00E8» anche. Un nome inventato («g12») non dice niente. */
private fun lettera(nome: String): String? = NOMI[nome] ?: when {
    nome.length == 1 -> nome
    nome.startsWith("uni") && nome.length == 7 -> nome.drop(3).toIntOrNull(16)?.toChar()?.toString()
    nome[0].isLetter() -> ACCENTI[nome.drop(1)]?.let { java.text.Normalizer.normalize("${nome[0]}$it", java.text.Normalizer.Form.NFC) }
    else -> null
}
