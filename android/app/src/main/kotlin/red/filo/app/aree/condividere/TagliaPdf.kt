package red.filo.app.aree.condividere

import java.io.File
import java.io.OutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.channels.Channels
import java.nio.channels.FileChannel
import red.filo.app.comune.DocumentoPdf
import red.filo.app.comune.Flusso
import red.filo.app.comune.Grezzo
import red.filo.app.comune.Nome
import red.filo.app.comune.PdfIncomprensibile
import red.filo.app.comune.Rimando

/** Il file senza metterlo in memoria: un PDF di duecento megabyte non ci starebbe. */
internal inline fun <T> conIByte(file: File, fai: (ByteBuffer) -> T): T =
    RandomAccessFile(file, "r").use { fai(it.channel.map(FileChannel.MapMode.READ_ONLY, 0, it.length())) }

/** Le voci che una pagina eredita dal gruppo in cui sta. */
private val EREDITATE = listOf("Resources", "MediaBox", "CropBox", "Rotate")

/**
 * Scrive in [a] un PDF con le sole [pagine] di [da], contate da 1: testo, caratteri e immagini restano quelli, e ciò che
 * serviva solo alle altre pagine non c'è. Lancia [PdfIncomprensibile] se non ci riesce.
 */
internal fun tagliaPdf(da: ByteBuffer, pagine: IntRange, a: OutputStream) {
    val documento = DocumentoPdf(da)
    if (documento.protetto) throw PdfIncomprensibile("protetto")
    val scelte = pagineDi(documento, pagine)
    if (scelte.size != pagine.count()) throw PdfIncomprensibile("trovate ${scelte.size} pagine su ${pagine.count()}")
    Scrittore(documento, a).scrivi(scelte)
}

/** [numero] nullo: una pagina scritta dentro l'elenco invece che a parte. */
private class Pagina(val numero: Int?, val voci: Map<String, Any>)

private fun pagineDi(documento: DocumentoPdf, quali: IntRange): List<Pagina> {
    val scelte = mutableListOf<Pagina>()
    val visti = mutableSetOf<Int>()
    var contate = 0
    fun gira(nodo: Any?, eredita: Map<String, Any>, profondo: Int) {
        if (contate >= quali.last || profondo > 200) return
        val numero = (nodo as? Rimando)?.numero
        val voci = documento.voci(nodo) ?: return
        val figli = documento.leggi(voci["Kids"]) as? List<*>
        val sue = eredita + EREDITATE.mapNotNull { nome -> voci[nome]?.let { nome to it } }
        if (figli == null) {
            // La stessa pagina può stare due volte nell'elenco; un gruppo dentro sé stesso no.
            if (++contate in quali) scelte += Pagina(numero, voci + sue)
        } else if (numero == null || visti.add(numero)) {
            figli.forEach { gira(it, sue, profondo + 1) }
        }
    }
    gira(documento.catalogo["Pages"], emptyMap(), 0)
    return scelte
}

private class Scrittore(private val documento: DocumentoPdf, private val a: OutputStream) {
    private var scritti = 0L
    private val dove = mutableListOf<Long>()
    private val nuovi = HashMap<Int, Int>()
    private val inCoda = ArrayDeque<Pair<Int, Int>>()
    private val canale = Channels.newChannel(a)

    private fun numero(): Int = dove.apply { add(0) }.size
    private fun scrivi(testo: String) = scrivi(testo.toByteArray(Charsets.ISO_8859_1))
    private fun scrivi(byte: ByteArray) {
        a.write(byte)
        scritti += byte.size
    }

    private fun apri(numero: Int) {
        dove[numero - 1] = scritti
        scrivi("$numero 0 obj\n")
    }

    fun scrivi(pagine: List<Pagina>) {
        scrivi("%PDF-1.7\n%\u00E2\u00E3\u00CF\u00D3\n")
        val catalogo = numero()
        val elenco = numero()
        val numeri = pagine.map { numero() }
        pagine.zip(numeri).forEach { (pagina, nuovo) -> pagina.numero?.let { nuovi.putIfAbsent(it, nuovo) } }

        apri(catalogo)
        scrivi("<</Type/Catalog/Pages $elenco 0 R")
        // Quali livelli del disegno si vedono: senza, si vedrebbero tutti.
        documento.catalogo["OCProperties"]?.let { scrivi("/OCProperties "); valore(it) }
        scrivi(">>\nendobj\n")
        apri(elenco)
        scrivi("<</Type/Pages/Count ${pagine.size}/Kids[${numeri.joinToString(" ") { "$it 0 R" }}]>>\nendobj\n")
        for ((pagina, nuovo) in pagine.zip(numeri)) {
            apri(nuovo)
            scrivi("<</Parent $elenco 0 R")
            // Il resto della pagina parla di altre pagine: il filo di lettura, la struttura, le miniature.
            voci(pagina.voci - setOf("Parent", "B", "StructParents", "Thumb"))
            scrivi(">>\nendobj\n")
        }
        while (inCoda.isNotEmpty()) {
            val (vecchio, nuovo) = inCoda.removeFirst()
            apri(nuovo)
            valore(documento.leggi(Rimando(vecchio)))
            scrivi("\nendobj\n")
        }
        val indice = scritti
        scrivi("xref\n0 ${dove.size + 1}\n0000000000 65535 f \n")
        dove.forEach { scrivi(it.toString().padStart(10, '0') + " 00000 n \n") }
        scrivi("trailer\n<</Size ${dove.size + 1}/Root $catalogo 0 R>>\nstartxref\n$indice\n%%EOF\n")
    }

    private fun voci(voci: Map<String, Any>) = voci.forEach { (nome, cosa) -> scrivi("/$nome "); valore(cosa) }

    @Suppress("UNCHECKED_CAST")
    private fun valore(cosa: Any?) {
        when (cosa) {
            null -> scrivi("null")
            is Nome -> scrivi("/${cosa.nome}")
            is Grezzo -> scrivi(cosa.byte)
            is Rimando -> rimando(cosa)
            is List<*> -> { scrivi("["); cosa.forEach { valore(it); scrivi(" ") }; scrivi("]") }
            is Map<*, *> -> { scrivi("<<"); voci(cosa as Map<String, Any>); scrivi(">>") }
            is Flusso -> {
                scrivi("<<")
                voci(cosa.voci - "Length")
                scrivi("/Length ${cosa.lungo}>>\nstream\n")
                canale.write(documento.byte(cosa))
                scritti += cosa.lungo
                scrivi("\nendstream")
            }
        }
    }

    private fun rimando(a: Rimando) {
        val nuovo = nuovi[a.numero] ?: run {
            // Un link o un modulo può nominare una pagina rimasta fuori: seguirlo riporterebbe dentro tutto il documento.
            val tipo = (documento.voci(a)?.get("Type") as? Nome)?.nome
            if (tipo == "Page" || tipo == "Pages" || documento.leggi(a) == null) return scrivi("null")
            numero().also { nuovi[a.numero] = it; inCoda += a.numero to it }
        }
        scrivi("$nuovo 0 R")
    }
}
