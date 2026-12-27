package red.filo.app.aree.condividere

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello
import red.filo.app.comune.contratti.StatoArgomento.Tipo.NON_CI_STA
import red.filo.app.comune.contratti.StatoArgomento.Tipo.NOTA

class CosaCiStaTest {
    @get:Rule
    val cartella = TemporaryFolder()

    private val limiti = LimitiDelModello()
    private fun pdf(pagine: Int, mega: Long = 10, da: Int? = null, a: Int? = null) = Allegato.File("file:///$pagine", "a.pdf", PDF, mega * 1_000_000, pagine, da, a)

    @Test
    fun `il tipo lo dice il contenuto, non chi lo manda`() {
        fun b(testo: String) = testo.toByteArray(Charsets.ISO_8859_1)
        val casi = mapOf(
            b("%PDF-1.7\n") to Tipo.PDF, b("\u00FF\u00D8\u00FF\u00E0") to Tipo.FOTO, b("\u0089PNG\r\n") to Tipo.FOTO,
            b("RIFF\u0010\u0000\u0000\u0000WEBP") to Tipo.FOTO, b("\u0000\u0000\u0000\u0018ftypheic") to Tipo.FOTO,
            b("\u0000\u0000\u0000\u0018ftypisom") to Tipo.VIDEO, b("ID3\u0004") to Tipo.AUDIO,
            b("II*\u0000\u0008\u0000\u0000\u0000") to Tipo.FOTO_GREZZA, b("MM\u0000*\u0000\u0000\u0000\u0008") to Tipo.FOTO_GREZZA, b("{\\rtf1\\ansi ciao}") to Tipo.RTF,
            b("PK\u0003\u0004\u0014\u0000foto/1.jpg") to Tipo.ARCHIVIO, b("PK\u0003\u0004\u0014\u0000[Content_Types].xml") to Tipo.DOCUMENTO,
            "Perché no? 😀\n".toByteArray() to Tipo.TESTO, b("perch\u00E9 no\r\n") to Tipo.TESTO, b("\u00FF\u00FEc\u0000") to Tipo.TESTO,
            b("ab\u0000\u0001") to Tipo.SCONOSCIUTO, b("") to Tipo.VUOTO,
        )
        casi.forEach { (byte, tipo) -> assertEquals(String(byte), tipo, riconosci(byte)) }
    }

    @Test
    fun `un file troppo lungo si legge a pezzi, e nessuna pagina resta fuori`() {
        assertEquals("intero finché ci sta", pdf(200), conLePagine(pdf(200), limiti))
        assertEquals(1 to 200, conLePagine(pdf(900), limiti).let { it.da to it.a })
        assertEquals(listOf(1..200, 201..400, 401..500), intervalli(pdf(500), limiti))
        assertEquals("pesa due volte ciò che ci sta", listOf(1..100, 101..200), intervalli(pdf(200, mega = 180), limiti))
        assertEquals("pagine scelte fuori posto", 850 to 900, conLePagine(pdf(900, da = 850, a = 2_000), limiti).let { it.da to it.a })
        assertEquals("più di quante ne legge", 100 to 299, conLePagine(pdf(900, da = 100, a = 900), limiti).let { it.da to it.a })
    }

    /** Se il conto è sotto il vero, Filo promette pagine che il modello rifiuta insieme a tutta la domanda. */
    @Test
    fun `ciò che si legge in una volta sta nel modello anche se ogni pagina pesa il massimo`() {
        // Quanto pesa una pagina lo dice la guida ai PDF di Claude: 3.000 token di testo e 1.568 della sua immagine.
        assertTrue(pagineAllaVolta(pdf(900), limiti) * (3_000L + 1_568) <= 1_000_000)
        val cinese = Allegato.File("file:///c", "libro.txt", "text/plain", 9_000_000, 1_000)
        assertTrue("tremila ideogrammi a pagina, ognuno un token", pagineAllaVolta(cinese, limiti) * 3_000L <= 1_000_000)
        // Byte per token coi contatori pubblici; i modelli nuovi di Claude ne contano il 30% in più.
        for ((che, byteOgniToken) in mapOf("una chat esportata, con data e ora a ogni riga" to 2.2 / 1.3, "una tabella di numeri" to 1.7 / 1.3)) {
            for (byte in listOf(1_200_000L, 2_600_000L, 6_000_000L)) {
                val file = conLePagine(Allegato.File("file:///t", "t.txt", "text/plain", byte, (byte / LETTERE_PER_PAGINA).toInt()), limiti)
                val lette = if (file.da == null) byte else byte * (file.a!! - file.da!! + 1) / file.pagine!!
                assertTrue("$che da $byte byte: ne manda $lette", lette / byteOgniToken <= 1_000_000)
            }
        }
    }

    @Test
    fun `chi insieme agli altri non ci sta è l'ultimo arrivato, e il costo si dice solo se è molto`() {
        val lungo = conLePagine(pdf(900), limiti)
        val note = note(listOf(lungo, Allegato.Testo("ciao"), pdf(10), Allegato.Immagine("file:///f", "image/jpeg")), limiti.copy(prezzo = 4_000_000))
        assertEquals(listOf(NOTA, null, NON_CI_STA, null), note.values.map { it?.tipo })
        val frase = note.getValue(lungo)!!.frase
        assertTrue(frase, "Ne leggo 200 per volta. Da 1 a 200" in frase && "circa 3 $" in frase)
    }

    @Test
    fun `una foto arriva alla misura che il modello guarda, e una piccola resta com'è`() {
        for ((larga, alta) in listOf(4000 to 3000, 3000 to 4000, 12_000 to 900, 2576 to 2576, 1 to 9_000)) {
            val (l, a) = misuraFoto(larga, alta, limiti)
            val token = ((l + 27) / 28L) * ((a + 27) / 28L)
            assertTrue("$larga×$alta diventa $l×$a", maxOf(l, a) <= limiti.latoFoto && token <= limiti.tokenFoto)
            assertTrue("$larga×$alta diventa $l×$a, più piccola del necessario", maxOf(l, a) > limiti.latoFoto * 0.95 || token > limiti.tokenFoto * 0.9)
        }
        assertEquals(800 to 600, misuraFoto(800, 600, limiti))
    }

    @Test
    fun `una schermata lunga resta larga quanto serve a leggerla, e i suoi pezzi non perdono righe`() {
        for (alta in listOf(5_000, 10_000, 20_000, 60_000, 100_000)) {
            val (l, a) = misuraTenuta(1080, alta, limiti)
            assertTrue("1080×$alta diventa $l×$a", l >= 600 && a <= 65_500)
            val pezzi = strisce(l, a, limiti)
            for (p in pezzi) assertEquals("il modello la guarda com'è: $l×${p.count()}", l to p.count(), misuraFoto(l, p.count(), limiti))
            assertEquals(0 to a - 1, pezzi.first().first to pezzi.last().last)
            assertTrue("ognuno ripete la fine di quello prima", pezzi.zipWithNext().all { (prima, dopo) -> prima.last - dopo.first >= 100 })
        }
        // Una schermata normale, una foto, un panorama: una foto sola, come sempre.
        for ((l, a) in listOf(1080 to 2400, 1440 to 3200, 3000 to 4000, 12_000 to 900)) {
            assertEquals(misuraFoto(l, a, limiti), misuraTenuta(l, a, limiti))
            assertEquals(1, misuraTenuta(l, a, limiti).let { strisce(it.first, it.second, limiti) }.size)
        }
    }

    @Test
    fun `un testo si legge giusto comunque sia scritto, e le sue pagine rimesse insieme sono lui`() {
        val testo = "Perché costa 5 €? " + "parola è 😀 ".repeat(2_000) + "x".repeat(9_000) + "\nfine"
        for (come in listOf(Charsets.UTF_8, Charsets.UTF_16)) assertEquals(testo, copiato(testo.toByteArray(come)).readText())
        val vecchio = "Perché costa 5 €?"
        assertEquals(vecchio, copiato(vecchio.toByteArray(charset("windows-1252"))).readText())

        val pagine = PagineDiTesto(copiato(testo.toByteArray()))
        assertEquals(testo, (1..pagine.quante).joinToString("") { pagine.testo(it..it) })
        assertTrue("${pagine.quante} pagine", pagine.quante in 10..13)
        assertEquals("un file vuoto ha una pagina", 1, PagineDiTesto(cartella.newFile()).quante)
    }

    @Test
    fun `di un RTF si leggono le parole e non i segni`() {
        val scritto = """{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Arial;}}{\*\generator Prova;}{\info{\title segreto}}\uc1
\pard\f0\fs24 Perch\'e9 \b no\b0 ? Costa 5 \u8364? al mese.\par {\pict\wmetafile8 0102ff}Una \{graffa\}\tab e fine.}"""
        val a = cartella.newFile()
        rtfInTesto(cartella.newFile().apply { writeText(scritto) }, a)
        assertEquals("Perché no? Costa 5 € al mese.\nUna {graffa}\te fine.", a.readText())
    }

    /** Quanto lavorare lo dice il file: uno fatto apposta terrebbe occupato il telefono per minuti, o ne riempirebbe la memoria. */
    @Test(timeout = 20_000)
    fun `un RTF rovinato si legge in un attimo`() {
        val a = cartella.newFile()
        rtfInTesto(cartella.newFile().apply { writeText("{\\rtf1 ciao {\\pict\\bin2147483647 x} dopo}") }, a)
        assertEquals("ciao ", a.readText())
        val annidato = cartella.newFile().apply { writeText("{\\rtf1 " + "{".repeat(1_000_000)) }
        assertTrue(runCatching { rtfInTesto(annidato, a) }.exceptionOrNull() is NonPreso)
    }

    private fun copiato(byte: ByteArray): File = cartella.newFile().also { a -> inUtf8(cartella.newFile().apply { writeBytes(byte) }, a) }
}
