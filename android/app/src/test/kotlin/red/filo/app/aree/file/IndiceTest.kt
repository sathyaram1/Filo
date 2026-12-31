package red.filo.app.aree.file

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Freno
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaTestoDiFile
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Cosa si legge dei documenti, e quanto costa con un telefono pieno. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class IndiceTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val oggi = LocalDate.now()
    private val file = FileDiProva(app)
    private val servizi = ServiziFinti(app, listOf(File), CoroutineScope(SupervisorJob() + Dispatchers.Default)).apply {
        permessi.stati[Permesso.FOTO] = StatoPermesso.DATO
        permessi.stati[Permesso.FOTO_E_FILE] = StatoPermesso.DATO
    }
    private val trovafile = File.trovafile(servizi)
    private val indice = trovafile.indice

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun aspetta(vero: () -> Boolean) = runBlocking { withTimeout(60_000) { while (!vero()) delay(20) } }
    private fun nomi(frase: String) = trovafile.tutti(frase).second.file.map { it.file.nome }

    @Test
    fun `un documento rovinato, protetto o senza testo si trova dal nome, non ferma gli altri e non si riapre`() {
        val buono = FileDiProva.pdf("Verbale della riunione di condominio")
        file.metti("rovinato.pdf", oggi, byte = buono.copyOf(buono.size / 3))
        file.metti("finto.pdf", oggi, byte = "%PDF-1.7 <<<<[[[[((((".toByteArray())
        file.metti("protetto.pdf", oggi, byte = FileDiProva.pdf("Estratto conto riservato", altroInFondo = "/Encrypt 5 0 R"))
        file.metti("scansione.pdf", oggi, byte = FileDiProva.pdf(""))
        file.metti("buono.pdf", oggi, byte = buono)
        file.metti("lettera.docx", oggi, byte = docx("Gentile amm", "inistratore, chiedo la copia del regolamento"))
        file.metti("vecchio.pdf", oggi.minusDays(200), byte = FileDiProva.pdf("Garanzia della caldaia", conMappa = true))
        servizi.aree.avvia()
        aspetta { indice.adessoCe != null && indice.aChePunto().first == 6 }
        assertEquals("i vecchi aspettano il telefono fermo", listOf<String>(), nomi("garanzia caldaia"))
        runBlocking { assertTrue(indice.leggi(soloNuovi = false)) }

        assertEquals(listOf("buono.pdf"), nomi("verbale riunione"))
        assertEquals("una parola spezzata in due dal programma di scrittura", listOf("lettera.docx"), nomi("documento amministratore regolamento"))
        assertEquals(listOf("vecchio.pdf"), nomi("pdf garanzia caldaia"))
        assertEquals("ciò che è protetto non si legge", listOf<String>(), nomi("pdf estratto riservato"))
        for (nome in listOf("rovinato", "finto", "protetto", "scansione")) assertEquals(listOf("$nome.pdf"), nomi("$nome pdf"))

        val aperti = file.aperti.size
        runBlocking { indice.guarda(); indice.leggi(soloNuovi = false) }
        assertEquals("già visto, non si riapre", aperti, file.aperti.size)
        assertEquals("i testi restano anche in archivio", 7, runBlocking { servizi.archivio.testiDeiFile().tutti() }.size)
    }

    /** Un documento può arrivare da chiunque, e Filo lo apre da sé. */
    @Test
    fun `un documento fatto per non finire non ferma gli altri`() {
        val fattura = FileDiProva.pdf("Fattura del fabbro").toString(Charsets.ISO_8859_1)
        val inTondo = "/M Do ".repeat(3_000)
        val fatti = mapOf(
            "anello.pdf" to fattura.replace("/Kids[3 0 R]", "/Kids[2 0 R 2 0 R 2 0 R 3 0 R]"),
            "moduli.pdf" to fattura.replace("/Resources<<", "/Resources<</XObject<</M 9 0 R>>").replace("BT ", "$inTondo BT ") + "9 0 obj\n<</Subtype/Form>>\nstream\n$inTondo\nendstream\nendobj\n",
            "testate.html" to "<head ".repeat(87_000) + "<p>Fattura del <b>fab</b>bro</p>",
            "normale.html" to "<html><head><title>No</title></head><style>p{}</STYLE><p>Fattura&nbsp;del <span id=a>fab</span>bro</p>",
            "minori.html" to "Fattura del fabbro " + "<".repeat(500_000),
        )
        for ((nome, scritto) in fatti) {
            val inizio = System.nanoTime()
            val righe = primeRighe(nome, "", scritto.byteInputStream(Charsets.ISO_8859_1), Freno { System.nanoTime() - inizio > 5e9 })
            assertTrue("$nome: ${righe?.take(80)}", righe!!.startsWith("Fattura del fabbro"))
            println("SENZA FINE: $nome in ${(System.nanoTime() - inizio) / 1_000_000} ms")
        }

        file.metti("infinito.pdf", oggi, byte = INFINITO)
        val buono = file.metti("buono.pdf", oggi.minusDays(1), byte = FileDiProva.pdf("Verbale della riunione"))
        val indice = Indice(servizi, pazienza = 500)
        indice.accendi()
        aspetta { indice.adessoCe != null && indice.aChePunto() == 2 to 2 }
        assertEquals("Verbale della riunione", indice.prime(indice.adessoCe!!.tutti.first { it.id == buono.id })?.testo)
    }

    @Test
    fun `chi spegne durante una lettura cancella subito, e se si interrompe finisce alla partenza dopo`() {
        val inArchivio = { runBlocking { servizi.archivio.testiDeiFile().tutti() }.size }
        file.metti("referto.pdf", oggi, byte = FileDiProva.pdf("Esame del sangue"))
        servizi.aree.avvia()
        aspetta { inArchivio() == 1 }
        file.metti("infinito.pdf", oggi, byte = INFINITO)
        file.avvisa()
        aspetta { "infinito.pdf" in file.aperti }
        val inizio = System.nanoTime()
        servizi.impostazioni.scrivi(File.ACCESO, false)
        aspetta { inArchivio() == 0 && indice.adessoCe == null }
        assertTrue("${(System.nanoTime() - inizio) / 1e9} s", System.nanoTime() - inizio < 5e9)

        // Android ha chiuso l'app fra il tocco e la cancellazione: alla partenza dopo è già spento.
        runBlocking { servizi.archivio.testiDeiFile().metti(RigaTestoDiFile(1, 1, 1, "Esame del sangue")) }
        Trovafile(servizi).avvia()
        aspetta { inArchivio() == 0 }
    }

    @Test
    fun `l'accento, l'euro e gli a capo di un PDF si leggono come sono scritti`() {
        val testo = "Perché la città\nè cara: 84 (euro)"
        for (pdf in listOf(FileDiProva.pdf(testo), FileDiProva.pdf(testo, conMappa = true), FileDiProva.pdf(testo, inLettere = true))) {
            assertEquals("Perché la città è cara: 84 (euro)", primeRighe("a.pdf", "application/pdf", pdf.inputStream()))
        }
        assertNull(primeRighe("a.pdf", "application/pdf", FileDiProva.pdf("Segreto", altroInFondo = "/Encrypt 5 0 R").inputStream()))
    }

    @Test
    fun `con ventimila foto e mille documenti ogni lettera ha la risposta entro un decimo di secondo`() {
        val parole = "condominio verbale spese caldaia affitto contratto energia rata scuola visita analisi ricetta garanzia manuale assicurazione cantiere fornitura saldo acconto ringhiera".split(' ')
        val caso = java.util.Random(7)
        fun detto(quante: Int) = List(quante) { parole[caso.nextInt(parole.size)] + if (caso.nextInt(3) == 0) "${caso.nextInt(4000)}" else "" }.joinToString(" ")
        for (n in 1..20_000) file.metti("IMG_%05d.jpg".format(n), oggi.minusDays((n / 12).toLong()), if (n % 3 == 0) "WhatsApp/Media/WhatsApp Images/" else "DCIM/Camera/", ora = n % 24)
        for (n in 1..1_000) file.metti("documento($n).txt", oggi.minusDays((n % 700).toLong()), byte = detto(330).toByteArray())
        fun occupata(): Long { repeat(4) { System.gc(); Thread.sleep(50) }; return Runtime.getRuntime().run { totalMemory() - freeMemory() } }
        val prima = occupata()
        servizi.aree.avvia()
        val inizio = System.nanoTime()
        aspetta { indice.adessoCe != null }
        val elenco = (System.nanoTime() - inizio) / 1_000_000
        runBlocking { indice.leggi(soloNuovi = false) }
        assertEquals(1_000 to 1_000, indice.aChePunto())
        val letti = (System.nanoTime() - inizio) / 1_000_000
        val memoria = (occupata() - prima) / 1_048_576

        val frasi = listOf("foto bango sabato da whatsapp", "contratto affitto caldaia pdf", "bolletta energia ottobre", "verbale condominio della settimana scorsa", "giulia bruni", "IMG_19999")
        var peggiore = 0L to ""
        for (frase in frasi) for (n in 1..frase.length) {
            val scritto = frase.take(n)
            // Il più veloce di tre: una pausa della macchina di prova non è la ricerca.
            val tempo = (1..3).minOf { val t = System.nanoTime(); trovafile.cerca(scritto); System.nanoTime() - t }
            if (tempo > peggiore.first) peggiore = tempo to scritto
        }
        println("VENTIMILA: elenco in $elenco ms, testi in $letti ms, $memoria MB in più, la lettera più lenta %.1f ms («${peggiore.second}»)".format(peggiore.first / 1e6))
        assertTrue("«${peggiore.second}» in ${peggiore.first / 1e6} ms", peggiore.first < 100_000_000)
        assertTrue("$memoria MB", memoria < 64)
    }

    private fun docx(vararg pezzi: String) = ByteArrayOutputStream().also { fuori ->
        ZipOutputStream(fuori).use { z ->
            z.putNextEntry(ZipEntry("[Content_Types].xml")); z.write("<Types/>".toByteArray())
            z.putNextEntry(ZipEntry("word/document.xml"))
            z.write("<w:document><w:body><w:p>${pezzi.joinToString("") { "<w:r><w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">$it</w:t></w:r>" }}</w:p></w:body></w:document>".toByteArray())
        }
    }.toByteArray()

    private companion object {
        /** Ogni «trailer(» si rilegge fino in fondo: lo ferma solo il tempo. */
        val INFINITO = ("%PDF-1.4\n" + "trailer(".repeat(500_000)).toByteArray()
    }
}
