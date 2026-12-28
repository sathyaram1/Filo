package red.filo.app.aree.file

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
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

/** Prove della verifica di #3585, giro 2. La lancia lo spec accanto, che la copia fra quelle dell'app. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro2Test {
    private val giovedi = LocalDate.of(2026, 12, 24)
    private val testi = HashMap<Long, Prime>()
    private val vocabolario = Vocabolario()
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Application>(), listOf(File), CoroutineScope(SupervisorJob() + Dispatchers.Default)).apply {
        permessi.stati[Permesso.FOTO] = StatoPermesso.DATO
        permessi.stati[Permesso.FOTO_E_FILE] = StatoPermesso.DATO
    }
    private val telefono = FileDiProva(ApplicationProvider.getApplicationContext())
    private val trovafile get() = File.trovafile(servizi)

    @After
    fun chiudi() = servizi.ambito.cancel()

    // La ricerca da sola, su un elenco dato.

    private fun file(nome: String, giorno: String, testo: String = "", da: String = Provenienza.SCARICATI): FileNoto {
        val quando = LocalDate.parse(giorno).atTime(10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val id = testi.size + 1L
        testi[id] = Prime(testo, 0, 0)
        vocabolario.impara(testi.getValue(id).cercabile)
        val tipo = mapOf("pdf" to "application/pdf", "jpg" to "image/jpeg")[estensione(nome)] ?: "application/octet-stream"
        return FileNoto(id, quando / 1000, quando / 1000, 1000, nome, "Download/", Telefono.PRINCIPALE, tipo, quando, LocalDate.parse(giorno), da, " " + normalizza("Download/ $da")).also { vocabolario.impara(it.paroleNome) }
    }

    private fun cercati(frase: String, vararg file: FileNoto): Cercati {
        val elenco = Istantanea(file.sortedByDescending { it.quando }, Vista(StatoPermesso.DATO, StatoPermesso.DATO))
        return cerca(capisci(frase, giovedi, elenco.provenienze), elenco, { testi[it.id] }, vocabolario) { true }
    }

    private fun trova(frase: String, vararg file: FileNoto) = cercati(frase, *file).file.map { it.file.nome }
    private fun tutte(attese: Map<String, List<String>>, vararg file: FileNoto) = assertEquals(attese, attese.mapValues { (frase, _) -> trova(frase, *file).sorted() })

    // La ricerca sul telefono finto.

    private fun nomi(frase: String) = trovafile.tutti(frase).second.file.map { it.file.nome }
    private fun aspetta(vero: () -> Boolean) = runBlocking { withTimeout(10_000) { while (!vero()) delay(20) } }
    private fun accendi() {
        servizi.aree.avvia()
        aspetta { trovafile.indice.adessoCe?.tutti?.size == telefono.file.size }
        runBlocking { trovafile.indice.leggi(soloNuovi = false) }
    }

    @Test
    fun r1() {
        val due = listOf("acquisto.pdf", "scansione.pdf")
        tutte(
            mapOf(
                "pdf di ieri" to due, "il file pdf di ieri" to due, "documento pdf di ieri" to due, "pdf ricevuti ieri" to due, "mi serve il pdf di ieri" to due,
                "pdf dell'altro ieri" to listOf("enel.pdf", "scansione2.pdf"),
            ),
            file("scansione.pdf", "2026-12-23"), file("acquisto.pdf", "2026-12-23", "Ricevuta di pagamento. Questo documento è un file firmato e serve per la garanzia"),
            file("scansione2.pdf", "2026-12-22"), file("enel.pdf", "2026-12-22", "Bolletta dell'energia"),
        )
    }

    @Test
    fun r2() = tutte(
        mapOf(
            "foto del 12" to listOf("b.jpg"), "foto dal 12 al 19 dicembre" to listOf("b.jpg", "c.jpg", "d.jpg"), "foto del primo dicembre" to listOf("a.jpg"),
            "foto degli ultimi 7 giorni" to listOf("d.jpg", "e.jpg"), "foto dopo il 18 dicembre" to listOf("d.jpg", "e.jpg"),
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
        val attese = mapOf("dispensa 7" to "dispensa 7.pdf", "documento(3)" to "documento(3).pdf", "documento(3).pdf" to "documento(3).pdf")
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

    /** Si apre senza password; ne ha una solo per modificarlo. */
    @Test
    fun r7() {
        val letto = primeRighe("DOC_1.pdf", "application/pdf", Base64.getDecoder().decode(NON_SI_MODIFICA).inputStream())
        assertEquals("Bolletta della luce, consumi di dicembre", letto?.trim())
    }

    @Test
    fun r8() {
        telefono.metti("DOC_1.pdf", LocalDate.now().minusDays(30), byte = FileDiProva.pdf("Referto delle analisi"))
        accendi()
        assertEquals(listOf("DOC_1.pdf"), nomi("referto"))
        val suo = trovafile.indice.adessoCe!!.tutti.single()
        runBlocking { trovafile.escludi(suo) }
        assertEquals(listOf<String>(), nomi("referto"))
        runBlocking { trovafile.mostra(suo.chiave) }
        aspetta { nomi("referto") == listOf("DOC_1.pdf") }
    }

    @Test
    fun r9() {
        val prima = telefono.metti("contratto.pdf", LocalDate.now().minusDays(30), byte = FileDiProva.pdf("Contratto di affitto, canone di cinquecento euro"))
        accendi()
        assertEquals(listOf("contratto.pdf"), nomi("pdf cinquecento"))
        telefono.file[0] = FileDiProva.Suo(prima.id, prima.nome, prima.cartella, prima.tipo, prima.quando, FileDiProva.pdf("Contratto di affitto, canone di seicento euro mensili"), prima.padrone)
        runBlocking { trovafile.indice.guarda() }
        aspetta { nomi("pdf seicento") == listOf("contratto.pdf") }
        assertEquals("le parole di prima non ci sono più", emptyList<String>(), nomi("pdf cinquecento"))
    }

    @Test
    fun r10() {
        servizi.permessi.stati.clear()
        servizi.aree.avvia()
        aspetta { trovafile.indice.acceso }
        val detto = runBlocking { servizi.aree.azioni.first { it.nome == TROVA_FILE }.esegui(JSONObject().put("frase", "pdf di ieri")) }.frase
        assertFalse("Senza permesso Filo dice: «$detto»", detto.startsWith("Non trovo"))
    }

    @Test
    fun r11() {
        val foto = arrayOf(file("a.jpg", "2026-12-20"), file("b.jpg", "2026-12-21"), file("c.jpg", "2026-12-23"))
        assertEquals("«l'ultima foto» ne vuole una", true, cercati("l'ultima foto", *foto).chiaro)
        assertEquals("«ultime foto» no, e Invio ne apre una lo stesso", false, cercati("ultime foto", *foto).chiaro)
    }

    @Test
    fun r12() {
        servizi.permessi.stati.clear()
        servizi.aree.avvia()
        aspetta { trovafile.indice.acceso }
        assertEquals(listOf(trovafile.testoDi(Trovafile.Proposta.DOCUMENTI)), trovafile.cerca("scaricati").sopra.map { it.testo })
    }

    private companion object {
        const val NON_SI_MODIFICA = "JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPGU0Njg5NGVmN2M+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKL0ZvbnQgPDwKL0YxIDUgMCBSCj4+Cj4+Ci9NZWRpYUJveCBbIDAuMCAwLjAgMzAwIDMwMCBdCi9QYXJlbnQgMiAwIFIKL0NvbnRlbnRzIDYgMCBSCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9UeXBlIC9Gb250Ci9TdWJ0eXBlIC9UeXBlMQovQmFzZUZvbnQgL0hlbHZldGljYQovRW5jb2RpbmcgL1dpbkFuc2lFbmNvZGluZwo+PgplbmRvYmoKNiAwIG9iago8PAovTGVuZ3RoIDcxCj4+CnN0cmVhbQo9Lh8vnzrrCtWAxRL6Y8J3R0HNZf5b1TK0BRNP34++kmvU4X5X15FSR6pXUzYUXS2l04oeiqB/Ovcg+JHLp9Cr5gl81670QQplbmRzdHJlYW0KZW5kb2JqCjcgMCBvYmoKPDwKL1YgMgovUiAzCi9MZW5ndGggMTI4Ci9QIDQyOTQ5NjcyOTIKL0ZpbHRlciAvU3RhbmRhcmQKL08gPDViMmEzMjg3OGZjZmJlN2ZiNmM1ODQzZTk5N2E1ZTAyMTg2NDQwNDQ4ZDlmYjgzMWFhOWVjNmEzMDFmNTEzNjg+Ci9VIDw0YTRlZTJjZTYyNzdlZTE4Y2MxOTM5NjM2Y2EyYzQxNTI4YmY0ZTVlNGU3NThhNDE2NDAwNGU1NmZmZmEwMTA4Pgo+PgplbmRvYmoKeHJlZgowIDgKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDE1IDAwMDAwIG4gCjAwMDAwMDAwNTkgMDAwMDAgbiAKMDAwMDAwMDExOCAwMDAwMCBuIAowMDAwMDAwMTY3IDAwMDAwIG4gCjAwMDAwMDAyOTkgMDAwMDAgbiAKMDAwMDAwMDM5NiAwMDAwMCBuIAowMDAwMDAwNTE3IDAwMDAwIG4gCnRyYWlsZXIKPDwKL1NpemUgOAovUm9vdCAzIDAgUgovSW5mbyAxIDAgUgovSUQgWyA8MzgzMzMxMzg2NjY1NjU2MTMyMzc2MjY0MzAzMjMyMzk2NDYxNjQ2MTM2NjUzMjMzMzIzMzMxNjQ2MzMzNjU2ND4gPDM4MzMzMTM4NjY2NTY1NjEzMjM3NjI2NDMwMzIzMjM5NjQ2MTY0NjEzNjY1MzIzMzMyMzMzMTY0NjMzMzY1NjQ+IF0KL0VuY3J5cHQgNyAwIFIKPj4Kc3RhcnR4cmVmCjczMgolJUVPRgo="
    }
}
