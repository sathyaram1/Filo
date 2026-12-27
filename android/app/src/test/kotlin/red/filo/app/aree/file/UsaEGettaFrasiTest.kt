package red.filo.app.aree.file

import java.time.LocalDate
import java.time.ZoneId
import org.junit.Test

class UsaEGettaFrasiTest {
    private val oggi = LocalDate.of(2026, 12, 24)
    private val testi = HashMap<Long, Prime>()
    private val vocabolario = Vocabolario()
    private val file = listOf(
        file("documento(3).pdf", "2026-12-16", "Download/", "WhatsApp", "Condominio di via Verdi 8. Consuntivo 2026 delle spese dell'anno"),
        file("documento(4).pdf", "2026-12-17", "Download/", Provenienza.SCARICATI, "Preventivo per la ringhiera delle scale"),
        file("dispensa 7.pdf", "2026-12-10", "Download/", Provenienza.SCARICATI, "Biochimica: il ciclo di Krebs"),
        file("dispensa 8.pdf", "2026-12-11", "Download/", Provenienza.SCARICATI, "Biochimica: gli enzimi"),
        file("scansione_0012.pdf", "2026-12-22", "Download/", Provenienza.SCARICATI),
        file("enel.pdf", "2026-12-22", "Download/", Provenienza.SCARICATI, "Bolletta dell'energia. Aprire il file con attenzione"),
        file("CamScanner.pdf", "2026-12-23", "Download/", Provenienza.SCARICATI),
        file("acquisto.pdf", "2026-12-23", "Download/", Provenienza.SCARICATI, "Ricevuta di pagamento. Questo documento è un file firmato"),
        file("bolletta acqua.pdf", "2026-11-22", "Download/", Provenienza.SCARICATI, "Bolletta, consumo acqua"),
        file("IMG_20261212_101500.jpg", "2026-12-12", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("IMG_20261219_101500.jpg", "2026-12-19", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("IMG_20261223_101500.jpg", "2026-12-23", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("lettera.docx", "2026-12-03", "Documents/", "Documents"),
        file("spese.xlsx", "2026-12-20", "Documents/", "Documents"),
    )
    private val telefono = Istantanea(file.sortedByDescending { it.quando }, Vista(red.filo.app.comune.contratti.StatoPermesso.DATO, red.filo.app.comune.contratti.StatoPermesso.DATO))

    private fun file(nome: String, giorno: String?, cartella: String, da: String, testo: String? = null, ora: Int = 10): FileNoto {
        val data = giorno?.let(LocalDate::parse)
        val quando = data?.atTime(ora, 0)?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli() ?: 0
        val id = testi.size + 1L
        testi[id] = Prime(testo.orEmpty(), 0, 0)
        vocabolario.impara(testi.getValue(id).cercabile)
        val tipo = mapOf("pdf" to "application/pdf", "jpg" to "image/jpeg")[estensione(nome)] ?: "application/octet-stream"
        return FileNoto(id, quando / 1000, quando / 1000, 1000, nome, cartella, Telefono.PRINCIPALE, tipo, quando, data, da, " " + red.filo.app.comune.normalizza("$cartella $da")).also { vocabolario.impara(it.paroleNome) }
    }

    @Test
    fun esplora() {
        val frasi = """
            pdf dell'altro ieri|pdf dell'altroieri|pdf di martedì|foto dell'anno scorso|pdf dell'ultima settimana|bolletta dell'acqua
            pdf di ieri|il file pdf di ieri|file pdf di ieri|file pdf|documento pdf|documento pdf di ieri|pdf ricevuto ieri|pdf ricevuti ieri|documenti ricevuti ieri|foto fatte ieri|foto fatte sabato|foto fatta sabato
            consuntivo|consuntivo verdi|consuntivo via verdi|pdf via verdi|condominio via verdi|documento condominio verdi
            documento(3)|documento 3|documento(3).pdf|dispensa 7|dispensa 7 pdf|dispensa 7.pdf|pdf dispensa 8
            foto di sabato 12 dicembre|foto sabato 12/12|foto dal 12 al 19 dicembre|foto del primo dicembre|foto del 12
            documento word|file word|word|file excel|foglio excel|docx|xlsx|file xlsx
            pdf nell'ultimo mese|foto nell'ultima settimana|la bolletta che ho ricevuto martedì|bolletta ricevuta martedì
        """.trimIndent().replace("\n", "|").split("|").map { it.trim() }.filter { it.isNotEmpty() }
        val fuori = StringBuilder()
        for (f in frasi) {
            val c = capisci(f, oggi, telefono.provenienze)
            val r = cerca(c, telefono, { x -> testi[x.id] }, vocabolario) { true }
            fuori.append("$f => ${if (c.seNeParla) "P" else "no"} ${if (r.chiaro) "CHIARO " else ""}«${c.descritta()}» parole=${c.parole} cadute=${r.cadute} -> ${r.file.size}: ${r.file.take(6).map { it.file.nome }}\n")
        }
        java.io.File("/tmp/claude-0/-home-user-Filo/2c8aa4c4-781b-577e-8dc9-92c71a45070f/scratchpad/frasi2.txt").writeText(fuori.toString())
    }
}
