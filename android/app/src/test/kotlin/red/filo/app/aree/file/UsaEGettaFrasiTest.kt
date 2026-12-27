package red.filo.app.aree.file

import java.time.LocalDate
import java.time.ZoneId
import org.junit.Test

class UsaEGettaFrasiTest {
    private val oggi = LocalDate.of(2026, 12, 24)
    private val testi = HashMap<Long, Prime>()
    private val vocabolario = Vocabolario()
    private val file = listOf(
        file("documento(3).pdf", "2026-12-23", "Download/", "WhatsApp", "Condominio di via Verdi 8. Consuntivo 2026 delle spese"),
        file("DOC_20261222.pdf", "2026-12-22", "Download/", Provenienza.SCARICATI, "Preventivo per la ringhiera delle scale"),
        file("oggi.pdf", "2026-12-24", "Download/", Provenienza.SCARICATI, "Fattura n. 12 idraulico Rossi"),
        file("curriculum_marco.pdf", "2026-12-24", "Download/", Provenienza.SCARICATI, "Curriculum vitae di Marco Neri"),
        file("setup.apk", "2026-12-22", "Download/", Provenienza.SCARICATI, tipo = "application/vnd.android.package-archive"),
        file("IMG_20261224_081500.jpg", "2026-12-24", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("IMG_20261223_101500.jpg", "2026-12-23", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("IMG_20261219_101500.jpg", "2026-12-19", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("IMG-20261219-WA0004.jpg", "2026-12-19", "WhatsApp/Media/WhatsApp Images/", "WhatsApp", ora = 20),
        file("IMG_20251225_101500.jpg", "2025-12-25", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("Screenshot_20261223-0810.png", "2026-12-23", "Pictures/Screenshots/", Provenienza.SCREENSHOT),
        file("VID_20261012_180000.mp4", "2026-10-12", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("VID-20261221-WA0001.mp4", "2026-12-21", "WhatsApp/Media/WhatsApp Video/", "WhatsApp"),
        file("enel_12_26.pdf", "2026-12-10", "Download/", Provenienza.SCARICATI, "Enel Energia. Bolletta della luce, periodo ottobre e novembre"),
        file("documento(4).pdf", "2026-12-15", "Download/", Provenienza.SCARICATI, "Biochimica, dispensa 7: il ciclo di Krebs nei mitocondri"),
        file("dispensa anatomia.pdf", "2026-11-02", "Documents/", "Documents"),
        file("contratto affitto.docx", "2026-03-03", "Documents/", "Documents"),
        file("bilancio.xlsx", "2026-12-20", "Documents/", "Documents"),
        file("presentazione tesi.pptx", "2026-12-18", "Documents/", "Documents"),
        file("referto_sangue.pdf", "2026-12-01", "Download/", Provenienza.SCARICATI),
        file("vacanze.jpg", "2026-08-14", "Pictures/Telegram/", "Telegram"),
        file("PTT-20261223-WA0001.opus", "2026-12-23", "WhatsApp/Media/WhatsApp Voice Notes/", "WhatsApp", tipo = "audio/ogg"),
        file("foglio senza data.txt", null, "Documents/", "Documents"),
    )
    private val telefono = Istantanea(file.sortedByDescending { it.quando }, Vista(red.filo.app.comune.contratti.StatoPermesso.DATO, red.filo.app.comune.contratti.StatoPermesso.DATO))

    private fun file(nome: String, giorno: String?, cartella: String, da: String, testo: String? = null, ora: Int = 10, tipo: String = tipoDi(nome)): FileNoto {
        val data = giorno?.let(LocalDate::parse)
        val quando = data?.atTime(ora, 0)?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli() ?: 0
        val id = testi.size + 1L
        testi[id] = Prime(testo.orEmpty(), 0, 0)
        vocabolario.impara(testi.getValue(id).cercabile)
        return FileNoto(id, quando / 1000, quando / 1000, 1000, nome, cartella, Telefono.PRINCIPALE, tipo, quando, data, da, " " + red.filo.app.comune.normalizza("$cartella $da")).also { vocabolario.impara(it.paroleNome) }
    }

    private fun tipoDi(nome: String) = when (estensione(nome)) {
        "pdf" -> "application/pdf"
        "jpg" -> "image/jpeg"
        "png" -> "image/png"
        "mp4" -> "video/mp4"
        "txt" -> "text/plain"
        "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        else -> "application/octet-stream"
    }

    @Test
    fun esplora() {
        val frasi = """
            pdf di oggi|pdf oggi|pdf che ho scaricato ieri|il pdf che mi hanno mandato ieri|pdf ricevuto ieri|foto fatte ieri|foto che ho fatto ieri|le foto scattate sabato
            foto di stamattina|foto di ieri sera|foto stanotte|foto della settimana scorsa|foto di questa settimana|foto del mese scorso|foto di dicembre|foto di natale|foto di natale scorso
            foto dell'anno scorso|foto del 2025|foto di dicembre 2025|foto del 25 dicembre 2025|foto di 2 giorni fa|foto di due giorni fa|foto dell'altroieri|foto avantieri|foto del 25|foto 19/12/26|foto del weekend|foto dello scorso weekend|foto di fine settimana
            foto delle ultime due settimane|foto degli ultimi 7 giorni|foto recenti|ultime foto|ultimo video|l'ultimo pdf|l'ultima cosa scaricata|ultimo download|download di ieri|scaricati|file scaricati
            word|file word|documento word|excel|foglio excel|bilancio excel|powerpoint|presentazione|slide|xlsx|docx|.pdf|pdf.|PDF!!!|audio|audio whatsapp|vocali|messaggio vocale di ieri
            fattura|fatture|fattura idraulico|fattura rossi|bollette|bolletta enel|bolletta di dicembre|bolletta novembre|curriculum|cv|curriculum marco|documenti marco
            foto WhatsApp sabato|foto di whatsapp di sabato|foto da wapp|foto da instagram|foto telegram agosto|foto della fotocamera|video whatsapp|video da whatsapp di lunedì|video di lunedi
            documento|documenti|documento 3|documento(3)|documento(3).pdf|IMG_20261219|IMG_20261219_101500.jpg|DOC_20261222|carta d'identità|contratto|referto sangue|esame del sangue
            screenshot|screen di ieri|schermata di ieri|screenshots|foto ieri screenshot|galleria|immagini|apk|setup|file zip|zip|file di ieri|file|cartella download|documenti di novembre
            apri il pdf di ieri|aprimi il pdf di ieri|cerca pdf di ieri|dov'è il pdf di ieri|dove sono le foto di sabato|fammi vedere le foto di sabato|mostrami le foto di ieri|trova il contratto|vorrei il pdf di ieri|mi serve il contratto di affitto
            condividi il pdf di ieri|invia il pdf di ieri a Marco|foto a marco|photo|pictures|picture saturday|image|yesterday pdf|foto di sabato 19|foto sabato 19 dicembre|foto dal 19 al 23 dicembre|foto tra lunedì e mercoledì|foto prima di natale|pdf del 15|pdf 22 dicembre|pdf del 22-12|pdf 22.12.2026|pdf 2026-12-22|pdf del ventidue dicembre|pdf del primo dicembre|pdf 1 dicembre
            ricetta|scontrino|biglietto|biglietti aereo|foto documento|scansione|foto della bolletta|krebs|ciclo di krebs|mitocondri|enel|luce|verdi|via verdi 8|condominio|spese 2026
            come si apre un pdf|convertire pdf in word|foto di un gatto|sfondo|foto profilo|modificare foto|stampa foto|fare una foto|scatta una foto|editor pdf|download chrome|video divertenti|youtube video|google foto|google documenti|telegram|whatsapp|ieri|dicembre|marzo|oggi
        """.trimIndent().replace("\n", "|").split("|").map { it.trim() }.filter { it.isNotEmpty() }
        val fuori = StringBuilder()
        for (f in frasi) {
            val c = capisci(f, oggi, telefono.provenienze)
            val r = cerca(c, telefono, { x -> testi[x.id] }, vocabolario) { true }
            fuori.append("$f => parla=${c.seNeParla} altro=${c.chiedeAltro} chiaro=${r.chiaro} «${c.descritta()}» cadute=${r.cadute} -> ${r.file.size}: ${r.file.take(6).map { it.file.nome }}\n")
        }
        java.io.File("/tmp/claude-0/-home-user-Filo/2c8aa4c4-781b-577e-8dc9-92c71a45070f/scratchpad/frasi.txt").writeText(fuori.toString())
    }
}
