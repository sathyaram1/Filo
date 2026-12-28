package red.filo.app.comune

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.util.zip.Inflater

// Quanto basta a leggere gli oggetti di un PDF e a riscriverli, perché Android le pagine le disegna e basta: serve a chi ne
// taglia le pagine e a chi ne legge le prime righe. Ciò che non si capisce resta com'è scritto, in [Grezzo].

internal class PdfIncomprensibile(perche: String) : Exception(perche)

internal class Nome(val nome: String) {
    override fun equals(other: Any?) = other is Nome && other.nome == nome
    override fun hashCode() = nome.hashCode()
}
internal class Rimando(val numero: Int)
internal class Grezzo(val byte: ByteArray) {
    /** Nessun numero è lungo così: provarci con un testo di un mega, tante volte, non finirebbe. */
    val numero get() = if (byte.size > 64) null else String(byte, Charsets.ISO_8859_1).toDoubleOrNull()
    val intero get() = numero?.toLong()
}
internal class Flusso(val voci: Map<String, Any>, val inizio: Int, val lungo: Int)

/** Legge oggetti da [da], cominciando a [qui]. Ogni lettera guardata è un passo di [freno]. */
internal class LettorePdf(private val da: ByteBuffer, var qui: Int = 0, private val freno: Freno = Freno()) {
    private val fine = da.limit()
    val finito get() = qui >= fine

    private fun c(i: Int = qui): Int {
        freno.passo()
        return if (i in 0 until fine) da.get(i).toInt() and 0xFF else -1
    }
    private fun spazio(c: Int) = c == 0 || c == 9 || c == 10 || c == 12 || c == 13 || c == 32
    private fun confine(c: Int) = c < 0 || spazio(c) || c.toChar() in "()<>[]{}/%"

    fun saltaSpazi() {
        while (true) {
            while (spazio(c())) qui++
            if (c() != '%'.code) return
            while (c() >= 0 && c() != 10 && c() != 13) qui++
        }
    }

    fun parola(): String {
        saltaSpazi()
        val da = qui
        while (!confine(c())) qui++
        return testo(da, qui)
    }

    /** Vero, e va oltre, se qui c'è proprio [parola]. */
    fun eccola(parola: String): Boolean {
        saltaSpazi()
        if (!comincia(qui, parola)) return false
        qui += parola.length
        return true
    }

    fun comincia(i: Int, parola: String) = parola.indices.all { c(i + it) == parola[it].code }

    fun testo(da: Int, a: Int) = String(pezzo(da, a), Charsets.ISO_8859_1)
    fun pezzo(da: Int, a: Int) = ByteArray(a - da) { this.da.get(da + it) }

    fun intero(): Int = parola().toIntOrNull() ?: throw PdfIncomprensibile("numero atteso a $qui")

    fun oggetto(profondo: Int = 0): Any {
        if (profondo > 200) throw PdfIncomprensibile("oggetti troppo annidati")
        saltaSpazi()
        val da = qui
        when (c()) {
            -1 -> throw PdfIncomprensibile("finito a $qui")
            '/'.code -> { qui++; while (!confine(c())) qui++; return Nome(testo(da + 1, qui)) }
            '('.code -> { stringa(); return Grezzo(pezzo(da, qui)) }
            '['.code -> {
                qui++
                val elenco = mutableListOf<Any>()
                while (!eccola("]")) elenco += oggetto(profondo + 1)
                return elenco
            }
            '<'.code -> {
                if (c(qui + 1) != '<'.code) {
                    while (c() >= 0 && c() != '>'.code) qui++
                    qui++
                    return Grezzo(pezzo(da, minOf(qui, fine)))
                }
                qui += 2
                val voci = LinkedHashMap<String, Any>()
                while (!eccola(">>")) {
                    val chiave = oggetto(profondo + 1) as? Nome ?: throw PdfIncomprensibile("chiave attesa a $qui")
                    voci[chiave.nome] = oggetto(profondo + 1)
                }
                return voci
            }
        }
        val prima = parola()
        if (prima.isEmpty()) throw PdfIncomprensibile("segno inatteso a $qui")
        // «12 0 R» è un rimando: lo si sa solo guardando avanti.
        if (prima.all { it.isDigit() } && prima.length < 10) {
            val dopo = qui
            val seconda = parola()
            if (seconda.isNotEmpty() && seconda.length < 6 && seconda.all { it.isDigit() } && parola() == "R") return Rimando(prima.toInt())
            qui = dopo
        }
        return Grezzo(prima.toByteArray(Charsets.ISO_8859_1))
    }

    private fun stringa() {
        var dentro = 0
        do {
            when (c()) {
                -1 -> throw PdfIncomprensibile("stringa aperta")
                '\\'.code -> qui++
                '('.code -> dentro++
                ')'.code -> dentro--
            }
            qui++
        } while (dentro > 0)
    }

    /** L'oggetto scritto qui come «12 0 obj …», col suo numero. [lunghezza]: come si legge una lunghezza scritta altrove. */
    fun numerato(lunghezza: (Any?) -> Int?): Pair<Int, Any> {
        val numero = intero()
        intero()
        if (!eccola("obj")) throw PdfIncomprensibile("obj atteso a $qui")
        val cosa = oggetto()
        if (cosa !is Map<*, *> || !eccola("stream")) return numero to cosa
        if (c() == 13) qui++
        if (c() == 10) qui++
        @Suppress("UNCHECKED_CAST")
        val voci = cosa as Map<String, Any>
        val inizio = qui
        val detta = lunghezza(voci["Length"])
        if (detta != null && detta >= 0 && inizio + detta.toLong() <= fine) {
            qui = inizio + detta
            if (eccola("endstream")) return numero to Flusso(voci, inizio, detta)
        }
        var i = inizio
        while (i < fine && !(c(i) == 'e'.code && comincia(i, "endstream"))) i++
        if (i >= fine) throw PdfIncomprensibile("flusso senza fine")
        qui = i + 9
        if (c(i - 1) == 10) i--
        if (c(i - 1) == 13) i--
        return numero to Flusso(voci, inizio, i - inizio)
    }
}

/** Gli oggetti di un PDF, letti quando servono. */
internal class DocumentoPdf(private val da: ByteBuffer, val freno: Freno = Freno()) {
    private sealed interface Posto {
        class Qui(val dove: Int) : Posto
        class Dentro(val flusso: Int, val quale: Int) : Posto
    }

    private val posti = HashMap<Int, Posto>()
    private val aperti = HashMap<Int, Any?>()
    private val pacchi = HashMap<Int, List<Any>>()
    private var coda: Map<String, Any> = emptyMap()

    /** Prima di «%PDF» ci può essere altro: gli indirizzi si contano da lì. */
    private val base = lettore(da).let { l -> (0 until minOf(1024, da.limit())).firstOrNull { l.comincia(it, "%PDF-") } ?: 0 }

    init {
        runCatching { leggiIndice() }
        if (elenco(radice()) == null) ricostruisci()
        if (elenco(radice()) == null) throw PdfIncomprensibile("non trovo le pagine")
    }

    val protetto get() = "Encrypt" in coda

    private fun lettore(da: ByteBuffer, qui: Int = 0) = LettorePdf(da, qui, freno)

    private fun radice() = runCatching { voci(coda["Root"]) }.getOrNull()
    private fun elenco(radice: Map<String, Any>?) = runCatching { voci(radice?.get("Pages")) }.getOrNull()

    val catalogo: Map<String, Any> get() = radice()!!

    fun leggi(cosa: Any?): Any? = if (cosa is Rimando) oggetto(cosa.numero) else cosa

    @Suppress("UNCHECKED_CAST")
    fun voci(cosa: Any?): Map<String, Any>? = when (val letto = leggi(cosa)) {
        is Map<*, *> -> letto as Map<String, Any>
        is Flusso -> letto.voci
        else -> null
    }

    fun byte(flusso: Flusso): ByteBuffer = da.duplicate().apply { position(flusso.inizio); limit(flusso.inizio + flusso.lungo) }

    private fun lunghezza(cosa: Any?) = (leggi(cosa) as? Grezzo)?.intero?.toInt()

    private fun oggetto(numero: Int): Any? {
        if (numero in aperti) return aperti[numero]
        // Finché non è letto vale niente: un oggetto che rimanda a sé stesso non gira in tondo.
        aperti[numero] = null
        val letto = when (val posto = posti[numero]) {
            is Posto.Qui -> runCatching { lettore(da, posto.dove).numerato(::lunghezza) }.getOrNull()?.takeIf { it.first == numero }?.second
            is Posto.Dentro -> pacco(posto.flusso).getOrNull(posto.quale)
            null -> null
        }
        aperti[numero] = letto
        return letto
    }

    private fun pacco(numero: Int): List<Any> = pacchi.getOrPut(numero) {
        val flusso = oggetto(numero) as? Flusso ?: return@getOrPut emptyList()
        val dentro = ByteBuffer.wrap(sciolto(flusso))
        val primo = lunghezza(flusso.voci["First"]) ?: return@getOrPut emptyList()
        val indice = lettore(dentro)
        List(lunghezza(flusso.voci["N"]) ?: 0) { indice.intero(); indice.intero() }.map { lettore(dentro, primo + it).oggetto() }
    }

    private fun leggiIndice() {
        val l = lettore(da)
        val ultimo = (da.limit() - 9 downTo maxOf(0, da.limit() - 65_536)).first { l.comincia(it, "startxref") }
        l.qui = ultimo + 9
        val daVedere = ArrayDeque(listOf(l.intero()))
        val visti = mutableSetOf<Int>()
        while (daVedere.isNotEmpty()) {
            val dove = daVedere.removeFirst()
            if (!visti.add(dove)) continue
            val qui = lettore(da, base + dove)
            val voci = if (qui.eccola("xref")) tabella(qui) else flussoIndice(lettore(da, base + dove))
            if (coda.isEmpty()) coda = voci
            // Prima l'aggiunta della stessa versione, poi le versioni di prima: vince chi arriva per primo.
            listOf("XRefStm", "Prev").forEach { nome -> (voci[nome] as? Grezzo)?.intero?.let { daVedere += it.toInt() } }
        }
    }

    private fun tabella(l: LettorePdf): Map<String, Any> {
        while (!l.eccola("trailer")) {
            val primo = l.intero()
            repeat(l.intero()) {
                val dove = l.parola().toLong()
                l.intero()
                if (l.parola() == "n" && dove > 0) posti.putIfAbsent(primo + it, Posto.Qui((base + dove).toInt()))
            }
        }
        @Suppress("UNCHECKED_CAST")
        return l.oggetto() as Map<String, Any>
    }

    private fun flussoIndice(l: LettorePdf): Map<String, Any> {
        val flusso = l.numerato { (it as? Grezzo)?.intero?.toInt() }.second as? Flusso ?: throw PdfIncomprensibile("indice atteso")
        val dentro = sciolto(flusso)
        val larghi = interi(flusso.voci["W"]) ?: throw PdfIncomprensibile("indice senza misure")
        // Righe che non occupano niente non finirebbero mai: quante sono lo dice il file.
        if (larghi.size < 3 || larghi.any { it < 0 } || larghi.all { it == 0 }) throw PdfIncomprensibile("indice con misure impossibili")
        val gruppi = interi(flusso.voci["Index"]) ?: listOf(0, lunghezza(flusso.voci["Size"]) ?: 0)
        var qui = 0
        fun campo(largo: Int, senza: Long): Long {
            if (largo == 0) return senza
            var valore = 0L
            repeat(largo) { valore = (valore shl 8) or (dentro[qui++].toLong() and 0xFF) }
            return valore
        }
        val riga = larghi.sum()
        for ((primo, quanti) in gruppi.chunked(2).map { it[0] to it[1] }) {
            repeat(quanti) {
                freno.passo()
                if (qui + riga > dentro.size) return flusso.voci
                val tipo = campo(larghi[0], 1)
                val secondo = campo(larghi[1], 0)
                val terzo = campo(larghi[2], 0)
                if (tipo == 1L) posti.putIfAbsent(primo + it, Posto.Qui((base + secondo).toInt()))
                if (tipo == 2L) posti.putIfAbsent(primo + it, Posto.Dentro(secondo.toInt(), terzo.toInt()))
            }
        }
        return flusso.voci
    }

    private fun interi(cosa: Any?): List<Int>? = (leggi(cosa) as? List<*>)?.map {
        freno.passo()
        (it as? Grezzo)?.intero?.toInt() ?: return null
    }

    /** L'indice è rovinato: gli oggetti si cercano uno a uno. Di due con lo stesso numero vale l'ultimo scritto. */
    private fun ricostruisci() {
        listOf(posti, aperti, pacchi).forEach { it.clear() }
        coda = emptyMap()
        val l = lettore(da)
        var i = 0
        while (i < da.limit() - 3) {
            when {
                l.comincia(i, "obj") && !l.comincia(i - 3, "end") -> inizioDi(i)?.let { (numero, dove) -> posti[numero] = Posto.Qui(dove) }
                l.comincia(i, "trailer") -> runCatching { lettore(da, i + 7).oggetto() }.getOrNull()?.let { voci(it) }?.takeIf { "Root" in it }?.let { coda = it }
            }
            i++
        }
        for (numero in posti.keys.toList()) {
            val flusso = oggetto(numero) as? Flusso ?: continue
            when ((flusso.voci["Type"] as? Nome)?.nome) {
                "XRef" -> if ("Root" in flusso.voci && coda.isEmpty()) coda = flusso.voci
                "ObjStm" -> runCatching {
                    val indice = lettore(ByteBuffer.wrap(sciolto(flusso)))
                    repeat(lunghezza(flusso.voci["N"]) ?: 0) { quale ->
                        val dentro = indice.intero()
                        indice.intero()
                        if (posti.putIfAbsent(dentro, Posto.Dentro(numero, quale)) == null) aperti.remove(dentro)
                    }
                }
            }
        }
    }

    /** Dove comincia «12 0 obj», dato il posto di «obj». */
    private fun inizioDi(obj: Int): Pair<Int, Int>? {
        fun cifra(i: Int) = i >= 0 && da.get(i) in '0'.code.toByte()..'9'.code.toByte()
        fun bianco(i: Int) = i >= 0 && da.get(i).toInt() in listOf(9, 10, 13, 32)
        var i = obj - 1
        repeat(2) {
            if (!bianco(i)) return null
            while (bianco(i)) i--
            if (!cifra(i)) return null
            while (cifra(i)) i--
        }
        return lettore(da, i + 1).parola().toIntOrNull()?.let { it to i + 1 }
    }

    /** Solo i modi con cui si scrivono gli indici, i pacchi di oggetti e quasi tutte le pagine. */
    fun sciolto(flusso: Flusso): ByteArray {
        val filtri = leggi(flusso.voci["Filter"]).let { if (it is List<*>) it.map(::leggi) else listOfNotNull(it) }.map { (it as? Nome)?.nome }
        // Tanti flussi possono occupare gli stessi byte e avere gli stessi filtri: ognuno si paga per intero.
        freno.passo(flusso.lungo + filtri.size)
        var scritti = byte(flusso).let { b -> ByteArray(b.remaining()).also(b::get) }
        // Così scrive le pagine chi fa molte fatture e ricevute (ReportLab): prima strette, poi in lettere.
        val inLettere = filtri.firstOrNull() == "ASCII85Decode" || filtri.firstOrNull() == "A85"
        if (inLettere) scritti = daLettere(scritti)
        val restano = if (inLettere) filtri.drop(1) else filtri
        if (restano.isEmpty()) return scritti
        if (restano.size > 1 || (restano[0] != "FlateDecode" && restano[0] != "Fl")) throw PdfIncomprensibile("filtro sconosciuto")
        val sciolti = gonfia(scritti)
        val come = leggi(flusso.voci["DecodeParms"]).let { if (it is List<*>) it.lastOrNull() else it }.let(::voci) ?: return sciolti
        if ((lunghezza(come["Predictor"]) ?: 1) < 10) return sciolti
        return senzaPredizione(sciolti, lunghezza(come["Columns"]) ?: 1)
    }

    /** Cinque lettere da «!» a «u» valgono quattro byte, «z» quattro zeri, «~» è la fine. */
    private fun daLettere(scritti: ByteArray): ByteArray {
        val fuori = ByteArrayOutputStream(scritti.size)
        var valore = 0L
        var quante = 0
        fun scrivi(byte: Int) = repeat(byte) { fuori.write((valore shr (24 - 8 * it)).toInt() and 0xFF) }
        for (b in scritti) {
            val c = b.toInt().toChar()
            if (c == '~') break
            if (c == 'z' && quante == 0) { repeat(4) { fuori.write(0) }; continue }
            if (c !in '!'..'u') continue
            valore = valore * 85 + (c - '!')
            if (++quante == 5) { scrivi(4); valore = 0; quante = 0 }
        }
        if (quante > 1) {
            repeat(5 - quante) { valore = valore * 85 + 84 }
            scrivi(quante - 1)
        }
        return fuori.toByteArray()
    }

    private fun gonfia(scritti: ByteArray): ByteArray {
        val gonfio = Inflater().apply { setInput(scritti) }
        val fuori = ByteArrayOutputStream(scritti.size * 4)
        val pezzo = ByteArray(65_536)
        try {
            while (!gonfio.finished()) {
                val n = gonfio.inflate(pezzo)
                freno.passo(n)
                if (n == 0 && (gonfio.needsInput() || gonfio.needsDictionary())) break
                fuori.write(pezzo, 0, n)
                // Un pacco di oggetti sta in pochi mega: di più è un file fatto apposta per riempire la memoria.
                if (fuori.size() > 64 shl 20) throw PdfIncomprensibile("pacco troppo grande")
            }
        } catch (_: java.util.zip.DataFormatException) {
            if (fuori.size() == 0) throw PdfIncomprensibile("pacco rovinato")
        } finally {
            gonfio.end()
        }
        return fuori.toByteArray()
    }

    /** I predittori di PNG, un byte per colonna: è come li scrivono tutti. */
    private fun senzaPredizione(byte: ByteArray, colonne: Int): ByteArray {
        val righe = byte.size / (colonne + 1)
        val fuori = ByteArray(righe * colonne)
        for (r in 0 until righe) {
            freno.passo(colonne)
            val tipo = byte[r * (colonne + 1)].toInt()
            for (c in 0 until colonne) {
                val sinistra = if (c > 0) fuori[r * colonne + c - 1].toInt() and 0xFF else 0
                val sopra = if (r > 0) fuori[(r - 1) * colonne + c].toInt() and 0xFF else 0
                val angolo = if (r > 0 && c > 0) fuori[(r - 1) * colonne + c - 1].toInt() and 0xFF else 0
                val aiuto = when (tipo) {
                    0 -> 0
                    1 -> sinistra
                    2 -> sopra
                    3 -> (sinistra + sopra) / 2
                    4 -> {
                        val p = sinistra + sopra - angolo
                        listOf(sinistra, sopra, angolo).minBy { kotlin.math.abs(p - it) }
                    }
                    else -> throw PdfIncomprensibile("predittore sconosciuto")
                }
                fuori[r * colonne + c] = (byte[r * (colonne + 1) + 1 + c] + aiuto).toByte()
            }
        }
        return fuori
    }
}
