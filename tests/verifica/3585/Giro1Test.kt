package red.filo.app.aree.file

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.ZoneId
import kotlin.concurrent.thread
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.normalizza
import red.filo.app.finti.ServiziFinti

/** Prove della verifica di #3585, giro 1. La lancia lo spec accanto, che la copia fra quelle dell'app. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1Test {
    private val giovedi = LocalDate.of(2026, 12, 24)
    private val testi = HashMap<Long, Prime>()
    private val vocabolario = Vocabolario()
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Application>(), listOf(File), CoroutineScope(SupervisorJob() + Dispatchers.Default)).apply {
        permessi.stati[Permesso.FOTO] = StatoPermesso.DATO
        permessi.stati[Permesso.FOTO_E_FILE] = StatoPermesso.DATO
    }

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun file(nome: String, giorno: String, testo: String = "", da: String = Provenienza.SCARICATI): FileNoto {
        val quando = LocalDate.parse(giorno).atTime(10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val id = testi.size + 1L
        testi[id] = Prime(testo, 0, 0)
        vocabolario.impara(testi.getValue(id).cercabile)
        val tipo = mapOf("pdf" to "application/pdf", "jpg" to "image/jpeg")[estensione(nome)] ?: "application/octet-stream"
        return FileNoto(id, quando / 1000, quando / 1000, 1000, nome, "Download/", Telefono.PRINCIPALE, tipo, quando, LocalDate.parse(giorno), da, " " + normalizza("Download/ $da")).also { vocabolario.impara(it.paroleNome) }
    }

    private fun trova(frase: String, vararg file: FileNoto): List<String> {
        val telefono = Istantanea(file.sortedByDescending { it.quando }, Vista(StatoPermesso.DATO, StatoPermesso.DATO))
        return cerca(capisci(frase, giovedi, telefono.provenienze), telefono, { testi[it.id] }, vocabolario) { true }.file.map { it.file.nome }
    }

    private fun tutte(attese: Map<String, List<String>>, vararg file: FileNoto) = assertEquals(attese, attese.mapValues { (frase, _) -> trova(frase, *file).sorted() })

    @Test
    fun r1() {
        val due = listOf("acquisto.pdf", "scansione.pdf")
        val prima = listOf("enel.pdf", "scansione2.pdf")
        tutte(
            mapOf("pdf di ieri" to due, "il file pdf di ieri" to due, "documento pdf di ieri" to due, "pdf ricevuti ieri" to due, "pdf dell'altro ieri" to prima),
            file("scansione.pdf", "2026-12-23"), file("acquisto.pdf", "2026-12-23", "Ricevuta di pagamento. Questo documento è un file firmato"),
            file("scansione2.pdf", "2026-12-22"), file("enel.pdf", "2026-12-22", "Bolletta dell'energia"),
        )
    }

    @Test
    fun r2() = tutte(
        mapOf(
            "foto del 12" to listOf("b.jpg"), "foto dal 12 al 19 dicembre" to listOf("b.jpg", "c.jpg", "d.jpg"), "foto del primo dicembre" to listOf("a.jpg"),
            "foto degli ultimi 7 giorni" to listOf("d.jpg", "e.jpg"), "foto dell'anno scorso" to listOf("vecchia.jpg"),
        ),
        file("vecchia.jpg", "2025-08-10"), file("a.jpg", "2026-12-01"), file("b.jpg", "2026-12-12"), file("c.jpg", "2026-12-15"), file("d.jpg", "2026-12-19"), file("e.jpg", "2026-12-23"),
    )

    @Test
    fun r3() = tutte(
        mapOf("consuntivo" to listOf("documento(3).pdf"), "consuntivo verdi" to listOf("documento(3).pdf"), "pdf via verdi" to listOf("documento(3).pdf")),
        file("documento(3).pdf", "2026-12-16", "Condominio di via Verdi 8. Consuntivo delle spese"),
    )

    @Test
    fun r4() {
        val file = arrayOf(file("dispensa 7.pdf", "2026-12-10"), file("dispensa 8.pdf", "2026-12-11"), file("documento(3).pdf", "2026-12-12"), file("documento(4).pdf", "2026-12-13"))
        val attese = mapOf("dispensa 7" to "dispensa 7.pdf", "documento 3" to "documento(3).pdf", "documento(3)" to "documento(3).pdf", "documento(3).pdf" to "documento(3).pdf")
        assertEquals(attese, attese.mapValues { (frase, _) -> trova(frase, *file).firstOrNull() })
    }

    @Test
    fun r5() = tutte(
        mapOf("foto da whatsapp" to listOf("IMG-1.jpg"), "foto whatsapp business" to listOf("IMG-1.jpg")),
        file("IMG-1.jpg", "2026-12-23", da = "WhatsApp Business"),
    )

    @Test
    fun r6() = tutte(
        mapOf("file word" to listOf("lettera.docx"), "docx" to listOf("lettera.docx"), "file excel" to listOf("spese.xlsx")),
        file("lettera.docx", "2026-12-03"), file("spese.xlsx", "2026-12-20"), file("enel.pdf", "2026-12-22"),
    )

    @Test
    fun r8() {
        val lettura = thread(isDaemon = true) { runCatching { primeRighe("pagina.html", "text/html", "<style ".repeat(75_000).toByteArray().inputStream()) } }
        lettura.join(10_000)
        assertFalse("una pagina scritta male tiene fermi tutti gli altri documenti", lettura.isAlive)
    }

    @Test
    fun r9() {
        val file = FileDiProva(ApplicationProvider.getApplicationContext())
        file.metti("DOC_1.pdf", LocalDate.now().minusDays(30), byte = FileDiProva.pdf("Referto delle analisi"))
        servizi.aree.avvia()
        val trovafile = File.trovafile(servizi)
        fun nomi() = trovafile.tutti("referto").second.file.map { it.file.nome }
        fun aspetta(vero: () -> Boolean) = runBlocking { withTimeout(10_000) { while (!vero()) delay(20) } }
        aspetta { trovafile.indice.adessoCe?.tutti?.size == 1 }
        runBlocking { trovafile.indice.leggi(soloNuovi = false) }
        assertEquals(listOf("DOC_1.pdf"), nomi())
        val suo = trovafile.indice.adessoCe!!.tutti.single()
        runBlocking { trovafile.escludi(suo) }
        assertEquals(listOf<String>(), nomi())
        runBlocking { trovafile.mostra(suo.chiave) }
        aspetta { nomi() == listOf("DOC_1.pdf") }
    }
}
