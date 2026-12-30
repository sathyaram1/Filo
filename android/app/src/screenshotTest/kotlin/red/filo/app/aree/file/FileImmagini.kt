package red.filo.app.aree.file

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.unit.dp
import com.android.tools.screenshot.PreviewTest
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import red.filo.app.AspettiInteri
import red.filo.app.aree.ricerca.Comandi
import red.filo.app.aree.ricerca.Elenco
import red.filo.app.aree.ricerca.Motore
import red.filo.app.aree.ricerca.Righe
import red.filo.app.comune.Bozza
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.LocalAmbiente
import red.filo.app.comune.componenti.MessaggioDelFilo
import red.filo.app.comune.componenti.Tema
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.RigaInPiu
import red.filo.app.comune.contratti.Risultati
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.Trovate
import red.filo.app.comune.contratti.Trovatore
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.finti.CasaFinta

private val Oggi = LocalDate.of(2026, 12, 27)

/** Un tramonto o una pagina scritta, al posto delle anteprime che Android qui non sa fare. */
private class Anteprima(private val foto: Boolean, private val tinta: Int = 0) : Painter() {
    override val intrinsicSize = Size.Unspecified
    override fun DrawScope.onDraw() = clipPath(Path().apply { addRoundRect(RoundRect(Rect(Offset.Zero, size), CornerRadius(size.width / 6))) }) {
        if (foto) {
            val cielo = listOf(listOf(Color(0xFF4E7FB5), Color(0xFFF2C38B)), listOf(Color(0xFF8FB6C9), Color(0xFFE9E4D8)), listOf(Color(0xFF394A6B), Color(0xFFD98A6A)))[tinta % 3]
            drawRect(Brush.verticalGradient(cielo))
            drawCircle(Color(0xFFFFE6B0), size.width * 0.12f, Offset(size.width * 0.7f, size.height * 0.45f))
            drawPath(Path().apply { moveTo(0f, size.height * 0.75f); lineTo(size.width * 0.35f, size.height * 0.5f); lineTo(size.width, size.height * 0.85f); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, Color(0xFF3F5B4A))
        } else {
            drawRect(Color.White)
            for (r in 0..6) drawRect(Color(0xFF6B6B6B), Offset(size.width * 0.12f, size.height * (0.14f + r * 0.12f)), Size(size.width * (if (r == 0) 0.45f else if (r % 3 == 2) 0.6f else 0.76f), size.height * 0.035f))
        }
    }
}

private fun voce(nome: String, sotto: String) = VoceDiRicerca("file", nome, TipoDiVoce.FILE, nome, sotto, apri = Apertura.Intento("intent:#Intent;end"))
private fun app(tipo: TipoDiVoce, nome: String, sotto: String? = null) = VoceDiRicerca("$tipo", nome, tipo, nome, sotto, apri = Apertura.App("finta", "Principale"))
private fun quando(giorni: Long, da: String) = "${giornoInParole(Oggi.minusDays(giorni), Oggi)} · $da"

private object Fermo : Trovatore {
    override val nome = "file"
    override val cambi = MutableStateFlow(0)
    override fun cerca(testo: String) = Trovate()
    override fun apri(voce: VoceDiRicerca) = true
    override fun menu(voce: VoceDiRicerca) = Menu(voce.nome)
    override fun argomento(voce: VoceDiRicerca) = Allegato.Testo(voce.nome)

    @Composable
    override fun icona(voce: VoceDiRicerca): Painter = when (estensione(voce.nome)) {
        "jpg" -> Anteprima(foto = true, voce.nome.hashCode().mod(3))
        "pdf" -> Anteprima(foto = false)
        "docx" -> segno(SegnoDiFile.FOGLIO)
        "opus" -> segno(SegnoDiFile.AUDIO)
        "mp4" -> segno(SegnoDiFile.VIDEO)
        else -> segno(SegnoDiFile.SCATOLA)
    }
}

private val DelTelefono = listOf(app(TipoDiVoce.APP, "Foto"), app(TipoDiVoce.APP, "Google Foto"), app(TipoDiVoce.PERSONA, "Giulia Bruni", "WhatsApp"), app(TipoDiVoce.APP, "Mappe finte"))

private class RigheFerme(private val righe: Righe) : Risultati {
    override val aperti = MutableStateFlow(true)
    override val chiuse = MutableStateFlow(0)

    @Composable
    override fun Righe(modifier: Modifier) = Elenco(righe, Comandi(tutteLeApp = {}, delTrovatore = { v -> Fermo.takeIf { v.fonte == "file" } }), modifier)
    override fun invio() {}
    override fun fuoco(dentro: Boolean) {}
    override fun mettiDaParte() {}
}

@Composable
private fun Tastiera() = Box(Modifier.fillMaxWidth().height(300.dp).background(Tema.bordo), Alignment.Center) { BasicText("(tastiera)", style = Tema.testoTenue) }

@Composable
private fun Casa(scritto: String, trovate: Trovate, menu: Menu? = null) {
    val bozza = remember { Bozza(Bozza.Contenuto(scritto)) }
    AmbienteFilo(bozza) {
        val ambiente = LocalAmbiente.current
        remember { menu?.let { ambiente.apri(it, Rect(60f, 1300f, 800f, 1400f)) } }
        Column {
            Box(Modifier.weight(1f)) { CasaFinta(remember { RigheFerme(Righe(bozza.contenuto.value, Motore(DelTelefono).cerca(scritto), trovate = trovate)) }, bozza) }
            Tastiera()
        }
    }
}

private val Consuntivo = "Amministrazione condominio di via Verdi 8. Consuntivo 2026, spese di pulizia, luce delle scale e ascensore"
private val DueDocumenti = listOf(voce("documento(3).pdf", pezzoAttorno(Consuntivo, listOf("consuntivo"))!!), voce("Consuntivo_condominio_via_Verdi_8_definitivo_corretto_2025_firmato.pdf", quando(330, "Scaricati")))
private val FotoDiSabato = (1..5).map { voce("IMG_20261226_10150$it.jpg", quando(1, if (it < 4) "Fotocamera" else "WhatsApp")) }
private fun permesso(cosa: Permesso, sotto: String? = null, foglio: Boolean = false) =
    RigaInPiu("${cosa.motivo} · restano sul telefono", sotto, icona = { segno(if (foglio) SegnoDiFile.FOGLIO else SegnoDiFile.FOTO) }, alVia = {}) {}

@PreviewTest
@AspettiInteri
@Composable
fun DocumentiTrovati() = Casa("consuntivo pdf", Trovate(DueDocumenti, true, DueDocumenti[0], sotto = listOf(RigaInPiu("Sto ancora leggendo i documenti: 340 di 1.000"))))

@PreviewTest
@AspettiInteri
@Composable
fun FotoConParolaCaduta() = Casa(
    "foto bagno sabato",
    Trovate(FotoDiSabato, true, sotto = listOf(RigaInPiu(Trovafile.SOLO_QUELLE, icona = { segno(SegnoDiFile.FOTO) }, alVia = {}) {}), sopra = listOf(RigaInPiu("Foto di sabato · non so cercare “bagno” dentro le foto"), RigaInPiu("Altre 79 foto di sabato", icona = { segno(SegnoDiFile.FOTO) }) {})),
)

/** I file sotto app e persone: la frase non parla di loro. */
@PreviewTest
@AspettiInteri
@Composable
fun FileInFondo() = Casa("bruni", Trovate(listOf(voce("lettera Bruni.docx", quando(12, "Documents")), voce("PTT-20261223-WA0001.opus", quando(4, "WhatsApp")))))

@PreviewTest
@AspettiInteri
@Composable
fun PermessoDeiDocumenti() = Casa("bolletta", Trovate(seNeParla = true, sopra = listOf(permesso(Permesso.FOTO_E_FILE, "Accendi l'interruttore · apre anche le foto", foglio = true))))

@PreviewTest
@AspettiInteri
@Composable
fun PermessoDelleFoto() = Casa("foto di sabato", Trovate(seNeParla = true, sopra = listOf(permesso(Permesso.FOTO))))

@PreviewTest
@AspettiInteri
@Composable
fun NessunFile() = Casa("pdf di ieri per posta", Trovate(seNeParla = true, sopra = listOf(RigaInPiu("Della posta vedo solo gli allegati scaricati"), RigaInPiu("Non trovo PDF di ieri fra i file del telefono"))))

@PreviewTest
@AspettiInteri
@Composable
fun RicercaSpenta() = Casa("bolletta", Trovate(seNeParla = true, sopra = listOf(RigaInPiu(Trovafile.SPENTA, seNonCEAltro = true, icona = { segno(SegnoDiFile.FOGLIO) }) {})))

@PreviewTest
@AspettiInteri
@Composable
fun AppenaRinominato() = Casa("pdf di ieri", Trovate(DueDocumenti.drop(1), true, DueDocumenti[1], sotto = listOf(RigaInPiu(Trovafile.RINOMINATO, DueDocumenti[1].nome, icona = { segno(SegnoDiFile.FOGLIO) }) {})))

@PreviewTest
@AspettiInteri
@Composable
fun MenuDiUnFile() = Casa(
    "consuntivo pdf", Trovate(DueDocumenti, true, DueDocumenti[0]),
    Menu(DueDocumenti[1].nome, "Download · 31 gennaio · 1,2 MB", listOf("Condividi", "Rinomina", "Mostra nella cartella", "Non mostrarlo più").map { VoceDiMenu(it) {} }, CosaTrascinabile("Consuntivo", Allegato.Testo("Consuntivo"))),
)

@PreviewTest
@AspettiInteri
@Composable
fun ElencoIntero() = AmbienteFilo(remember { Bozza() }) {
    Column(Modifier.fillMaxSize()) {
        MessaggioDelFilo(CosaNelFilo.Nota("Foto di sabato · 84"))
        (FotoDiSabato + (6..9).map { voce("IMG-20261226-WA000$it.jpg", quando(1, "WhatsApp")) }).forEach { RigaDiUnFile(it, Fermo.icona(it)) {} }
    }
}

@PreviewTest
@AspettiInteri
@Composable
fun RinominaUnFile() = Bozza(Bozza.Contenuto("documento(3)")).let { bozza ->
    AmbienteFilo(bozza) {
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(1f)) { PaginaRinomina("documento(3).pdf", Anteprima(foto = false), bozza, "È troppo lungo: 312 lettere, e una con l'accento vale due. Ci stanno in 250") {} }
            Tastiera()
        }
    }
}
