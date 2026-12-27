package red.filo.app.aree.file

import java.time.LocalDate
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Ciò che la gente scrive, e il file che deve uscire. Oggi è giovedì 24 dicembre 2026; nomi e contenuti sono inventati. */
class FrasiDeiFileTest {
    private val oggi = LocalDate.of(2026, 12, 24)
    private val testi = HashMap<Long, Prime>()
    private val vocabolario = Vocabolario()
    private val file = listOf(
        file("documento(3).pdf", "2026-12-23", "Download/", "WhatsApp", "Condominio di via Verdi 8. Consuntivo 2026 delle spese"),
        file("DOC_20261222.pdf", "2026-12-22", "Download/", Provenienza.SCARICATI, "Preventivo per la ringhiera delle scale"),
        file("setup.apk", "2026-12-22", "Download/", Provenienza.SCARICATI, tipo = "application/vnd.android.package-archive"),
        file("IMG_20261219_101500.jpg", "2026-12-19", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("IMG-20261219-WA0004.jpg", "2026-12-19", "WhatsApp/Media/WhatsApp Images/", "WhatsApp", ora = 20),
        file("Screenshot_20261223-0810.png", "2026-12-23", "Pictures/Screenshots/", Provenienza.SCREENSHOT),
        file("VID_20261012_180000.mp4", "2026-10-12", "DCIM/Camera/", Provenienza.FOTOCAMERA),
        file("enel_12_26.pdf", "2026-12-10", "Download/", Provenienza.SCARICATI, "Enel Energia. Bolletta della luce, periodo ottobre e novembre"),
        file("documento(4).pdf", "2026-12-15", "Download/", Provenienza.SCARICATI, "Biochimica, dispensa 7: il ciclo di Krebs nei mitocondri"),
        file("dispensa anatomia.pdf", "2026-11-02", "Documents/", "Documents"),
        file("contratto affitto.docx", "2026-03-03", "Documents/", "Documents"),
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

    private fun trova(scritto: String, quando: LocalDate = oggi): Pair<Frase, Cercati> =
        capisci(scritto, quando, telefono.provenienze).let { it to cerca(it, telefono, { f -> testi[f.id] }, vocabolario) { true } }

    @Test
    fun `ogni frase trova il file che si aspetta chi la scrive`() {
        val foto = listOf("IMG_20261219_101500.jpg", "IMG-20261219-WA0004.jpg")
        val attese = listOf(
            "il pdf di ieri" to listOf("documento(3).pdf"),
            "pfd di ieri" to listOf("documento(3).pdf"),
            "pdf dell'altro ieri" to listOf("DOC_20261222.pdf"),
            // A pari giorno, prima quelle della fotocamera e poi quelle dei gruppi.
            "foto di sabato" to foto,
            "foto bango sabato" to foto,
            "foto del 19/12" to foto,
            "Foto del 19 dicembre" to foto,
            "immagini di sabato scorso" to foto,
            "FOTO SABATO" to foto,
            "fotto di sabbato" to foto,
            "manda foto bagno a Ferri" to foto + listOf("vacanze.jpg", "Screenshot_20261223-0810.png"),
            "ultima foto" to foto + listOf("vacanze.jpg", "Screenshot_20261223-0810.png"),
            "foto da whatsapp" to foto.drop(1),
            "quelle di wazap" to listOf("PTT-20261223-WA0001.opus", "documento(3).pdf", "IMG-20261219-WA0004.jpg"),
            "foto da telegram" to listOf("vacanze.jpg"),
            "foto di agosto" to listOf("vacanze.jpg"),
            "boleta luce" to listOf("enel_12_26.pdf"),
            "bolletta" to listOf("enel_12_26.pdf"),
            "trovami la bolletta della luce" to listOf("enel_12_26.pdf"),
            "consuntivo" to listOf("documento(3).pdf"),
            "consuntivo pdf ieri" to listOf("documento(3).pdf"),
            "il documento del condominio" to listOf("documento(3).pdf"),
            "krebs pdf" to listOf("documento(4).pdf"),
            "dispensa krebs settimana scorsa" to listOf("documento(4).pdf"),
            "pdf della settimana scorsa" to listOf("documento(4).pdf"),
            "dispensa anatomia" to listOf("dispensa anatomia.pdf"),
            "anatomia" to listOf("dispensa anatomia.pdf"),
            "preventivo ringhiera" to listOf("DOC_20261222.pdf"),
            "scaricato martedì" to listOf("DOC_20261222.pdf", "setup.apk"),
            "file di martedi" to listOf("DOC_20261222.pdf", "setup.apk"),
            "screenshot di ieri" to listOf("Screenshot_20261223-0810.png"),
            "schermate" to listOf("Screenshot_20261223-0810.png"),
            "video di ottobre" to listOf("VID_20261012_180000.mp4"),
            "video del 12.10.2026" to listOf("VID_20261012_180000.mp4"),
            "contratto affitto" to listOf("contratto affitto.docx"),
            "contrato afitto" to listOf("contratto affitto.docx"),
            "documenti di marzo" to listOf("contratto affitto.docx"),
            "referto" to listOf("referto_sangue.pdf"),
            "vocali di whatsapp" to listOf("PTT-20261223-WA0001.opus"),
        )
        for ((frase, nomi) in attese) assertEquals("«$frase»", nomi, trova(frase).second.file.map { it.file.nome })
    }

    @Test
    fun `una parola che non sta scritta da nessuna parte non fa sparire le altre, e si dice quale`() {
        val (frase, cercati) = trova("foto bagno sabato")
        assertEquals(2, cercati.file.size)
        assertEquals(listOf("bagno"), cercati.cadute)
        assertEquals("foto di sabato", frase.descritta())
        assertEquals("un PDF che non c'è non diventa un altro PDF", 0, trova("pdf della patente").second.file.size)
    }

    @Test
    fun `chi non cerca un file non se ne ritrova davanti`() {
        for (frase in listOf("Bruni", "sabato", "come faccio un video", "marco", "contatti", "sveglia alle 7")) assertFalse("«$frase»", trova(frase).first.seNeParla)
        assertTrue("chi vuole un'azione la chiede a Filo", trova("manda foto bagno a Ferri").first.chiedeAltro)
        assertFalse(trova("la foto di ieri").first.chiedeAltro)
    }

    @Test
    fun `se oggi è sabato, sabato è prima oggi e poi quello scorso`() {
        assertEquals(listOf("IMG_20261219_101500.jpg", "IMG-20261219-WA0004.jpg"), trova("foto di sabato", LocalDate.of(2026, 12, 26)).second.file.map { it.file.nome })
        assertEquals(2, trova("foto di sabato", LocalDate.of(2026, 12, 19)).second.file.size)
    }

    @Test
    fun `Invio apre un file solo se è chiaramente quello`() {
        for (frase in listOf("il pdf di ieri", "krebs pdf", "contratto affitto", "ultimo pdf")) assertTrue("«$frase»", trova(frase).second.chiaro)
        for (frase in listOf("foto di sabato", "foto bagno sabato", "pdf", "scaricato martedì")) assertFalse("«$frase»", trova(frase).second.chiaro)
    }

    private companion object {
        fun tipoDi(nome: String) = when (estensione(nome)) {
            "pdf" -> "application/pdf"
            "jpg" -> "image/jpeg"
            "png" -> "image/png"
            "mp4" -> "video/mp4"
            "txt" -> "text/plain"
            else -> "application/octet-stream"
        }
    }
}
