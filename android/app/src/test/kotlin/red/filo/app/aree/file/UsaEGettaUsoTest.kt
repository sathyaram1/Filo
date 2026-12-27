package red.filo.app.aree.file

import android.app.Application
import android.content.Intent
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import java.time.LocalDate
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.condividere.Condividere
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.aree.ricerca.Rubrica
import red.filo.app.aree.ricerca.TelefonoDiProva
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class UsaEGettaUsoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val oggi = LocalDate.now()
    private val file = FileDiProva(app)
    private val servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca, File, Condividere))
    private val filo get() = servizi.filo as FiloFinto
    private val trovafile get() = File.trovafile(servizi)
    private val cercatore get() = servizi.aree.risultati as Cercatore

    @Before
    fun prepara() = WorkManagerTestInitHelper.initializeTestWorkManager(app)

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun accendi() {
        TelefonoDiProva(app).apply {
            installa("Foto", "finta.foto"); installa("Mappe finte", "finta.mappe"); installa("Documenti", "finta.documenti"); installa("Lettore PDF", "finta.pdf")
            rubrica.aggiungi("bruni", "Giulia Bruni", Rubrica.NUMERO to "+39 333 1112223")
            rubrica.aggiungi("marco", "Marco Neri", Rubrica.NUMERO to "+39 333 1112224")
        }
        for (p in listOf(Permesso.PERSONE, Permesso.FOTO, Permesso.FOTO_E_FILE)) servizi.permessi.stati[p] = StatoPermesso.DATO
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza) {
                    val pila by servizi.navigazione.pila.collectAsState()
                    servizi.aree.schermate.first { it.nome == pila.last().schermata }.contenuto(pila.last().argomento)
                }
            }
        }
        aspetta("le fonti") { cercatore.cheSiChiama("Giulia Bruni") != null }
        aspetta("l'elenco dei file") { trovafile.indice.adessoCe != null }
        aspetta("i testi nuovi") { trovafile.indice.aChePunto().let { (letti, tutti) -> letti == tutti } }
    }

    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private val barra get() = schermo.onNodeWithContentDescription(SCRIVI_A_FILO)
    private fun riga(testo: String) = schermo.onNodeWithText(testo)
    private fun siLegge(testo: String) = schermo.onAllNodes(hasText(testo)).fetchSemanticsNodes().isNotEmpty()
    private fun vediRiga(testo: String) = aspetta("«$testo» fra ${testi()}") { siLegge(testo) }
    private fun testi() = schermo.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text)).fetchSemanticsNodes().map { n -> n.config.getOrNull(SemanticsProperties.Text)?.joinToString(" / ") + if (n.config.getOrNull(SemanticsProperties.Selected) == true) " [ACCESA]" else "" }

    private fun scrivi(testo: String) {
        barra.performTextReplacement(testo)
        aspetta("i risultati di «$testo»") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
    }

    private fun esciETorna() {
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        schermo.waitForIdle()
    }

    private fun dillo(cosa: String) = java.io.File("/tmp/claude-0/-home-user-Filo/2c8aa4c4-781b-577e-8dc9-92c71a45070f/scratchpad/uso.txt").appendText(cosa + "\n")

    @Test
    fun a_impara_e_non_si_vede_a_barra_vuota() {
        file.metti("documento(3).pdf", oggi, byte = FileDiProva.pdf("Consuntivo delle spese di Verdi"))
        file.metti("documento(4).pdf", oggi, byte = FileDiProva.pdf("Consuntivo delle spese di Rossi"), ora = 1)
        accendi()
        scrivi("consuntivo")
        dillo("a1 ${testi()}")
        riga("documento(4).pdf").performClick(); schermo.waitForIdle()
        esciETorna()
        dillo("a2 tornato: «${servizi.bozza.contenuto.value.testo}» ${testi()}")
        assertEquals("consuntivo", servizi.bozza.contenuto.value.testo)
        riga("documento(3).pdf").performClick(); schermo.waitForIdle()
        esciETorna()
        scrivi("")
        barra.performClick(); schermo.waitForIdle()
        dillo("a3 vuota: ${testi()}")
        assertFalse(testi().any { "documento" in it })
        scrivi("consuntivo")
        dillo("a4 ${testi()}")
        assertTrue(testi().any { it.startsWith("documento(3).pdf") && "ACCESA" in it })
    }

    @Test
    fun b_trascinato_sulla_barra() {
        file.metti("documento(3).pdf", oggi, byte = FileDiProva.pdf("Consuntivo delle spese"))
        accendi()
        scrivi("consuntivo")
        val r = riga("documento(3).pdf").fetchSemanticsNode().boundsInRoot
        val b = barra.fetchSemanticsNode().boundsInRoot
        riga("documento(3).pdf").performTouchInput {
            down(center); advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100); moveBy(Offset(0f, 30f)); moveBy(b.center - r.center - Offset(0f, 30f)); up()
        }
        schermo.waitForIdle()
        aspetta("allegato") { servizi.bozza.contenuto.value.allegati.isNotEmpty() }
        Thread.sleep(500); schermo.waitForIdle()
        dillo("b ${servizi.bozza.contenuto.value} stati=${servizi.bozza.stati.value} ${testi()}")
        assertEquals("", servizi.bozza.contenuto.value.testo)
    }

    @Test
    fun c_un_tipo_che_filo_non_legge_e_uno_enorme() {
        file.metti("setup.apk", oggi, tipo = "application/vnd.android.package-archive", byte = ByteArray(100) { it.toByte() })
        file.metti("tabella.xlsx", oggi, tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", byte = ByteArray(100) { it.toByte() })
        file.metti("lettera.docx", oggi, byte = ByteArray(100) { it.toByte() })
        file.metti("vocale.opus", oggi, tipo = "audio/ogg", byte = ByteArray(100) { it.toByte() })
        file.metti("filmino.mp4", oggi, byte = ByteArray(100) { it.toByte() })
        accendi()
        for (n in listOf("setup", "tabella", "lettera", "vocale", "filmino")) {
            scrivi("file $n")
            val nome = file.file.first { it.nome.startsWith(n) }.nome
            riga(nome).performTouchInput { longClick() }
            dillo("c menu $nome: ${testi()}")
            schermo.onAllNodes(hasText("Chiedi a Filo")).fetchSemanticsNodes().size.let { q -> schermo.onAllNodes(hasText("Chiedi a Filo"))[q - 1].performClick() }
            schermo.waitForIdle(); Thread.sleep(400); schermo.waitForIdle()
            dillo("c $nome: ${servizi.bozza.contenuto.value} stati=${servizi.bozza.stati.value.values.map { it.testo }} | ${testi()}")
            servizi.bozza.prendiTutto()
            schermo.waitForIdle()
        }
    }

    @Test
    fun d_nessuna_app() {
        file.metti("disegno.dwg", oggi, tipo = "application/acad")
        accendi()
        shadowOf(app).checkActivities(true)
        scrivi("file disegno")
        riga("disegno.dwg").performClick(); schermo.waitForIdle(); Thread.sleep(300); schermo.waitForIdle()
        dillo("d ${testi()} toast=${ShadowToast.getTextOfLatestToast()}")
        shadowOf(app).checkActivities(false)
        while (shadowOf(app).nextStartedActivity != null) Unit
        riga("${Trovafile.NESSUNA_APP} · Condividi").performClick(); schermo.waitForIdle()
        aspetta("condividi") { shadowOf(app).peekNextStartedActivity() != null }
        assertEquals(Intent.ACTION_CHOOSER, shadowOf(app).nextStartedActivity.action)
        dillo("d2 ${testi()}")
    }

    @Test
    fun e_frasi_strane() {
        file.metti("documento(3).pdf", oggi, byte = FileDiProva.pdf("Consuntivo delle spese"))
        file.metti("foto \uD83C\uDF84 <b>natale</b>.jpg", oggi)
        file.metti("senza_estensione", oggi, tipo = "application/pdf")
        accendi()
        for (f in listOf("   ", "pdf ".repeat(3000), "\uD83C\uDF84", "foto \uD83C\uDF84", "<b>natale", "pdf <script>alert(1)</script>", "%", "pdf %_'\"", "((((", "pdf 99/99/9999", "foto del 31 febbraio", "foto del 30/2", "pdf 0/0", "file 1", "-", "pdf\ndi oggi")) {
            scrivi(f)
            dillo("e «${f.take(40)}» ${testi().map { it.take(80) }}")
        }
    }

    @Test
    fun f_app_e_persone() {
        file.metti("curriculum Marco.pdf", oggi, byte = FileDiProva.pdf("Marco Neri curriculum"))
        file.metti("documento(3).pdf", oggi, byte = FileDiProva.pdf("Gentile Marco, mappe del catasto"))
        file.metti("IMG_1.jpg", oggi, "DCIM/Camera/")
        file.metti("mappe.png", oggi, "Pictures/")
        accendi()
        for (f in listOf("m", "ma", "mar", "marco", "mappe", "foto", "f", "documenti", "documento", "pdf", "p", "pd", "file", "video", "bruni", "marco neri", "curriculum", "foto marco", "whatsapp", "documento marco", "manda il pdf a marco")) {
            scrivi(f)
            dillo("f «$f» ${testi()}")
        }
    }

    @Test
    fun g_rinomina_due_volte_e_filo() {
        file.metti("documento(3).pdf", oggi, byte = FileDiProva.pdf("Consuntivo delle spese"))
        accendi()
        scrivi("consuntivo")
        riga("documento(3).pdf").performTouchInput { longClick() }
        dillo("g menu ${testi()}")
        riga("Rinomina").performClick(); schermo.waitForIdle()
        val campo = schermo.onNodeWithContentDescription("Nome nuovo")
        dillo("g pagina ${testi()}")
        for (n in listOf("a/b:c", "..", "x".repeat(400), "nome.pdf", "\uD83C\uDF84 spese")) {
            campo.performTextReplacement(n); campo.performImeAction(); Thread.sleep(300); schermo.waitForIdle()
            dillo("g «${n.take(20)}» -> ${file.file.map { it.nome }} ${testi()} pila=${servizi.navigazione.pila.value.size}")
            if (servizi.navigazione.pila.value.size == 1) { aspetta("riga") { siLegge(file.file[0].nome) }; schermo.onAllNodes(hasText(file.file[0].nome))[0].performTouchInput { longClick() }; riga("Rinomina").performClick(); schermo.waitForIdle() }
        }
        dillo("g filo ${filo.cose}")
    }

    @Test
    fun h_whatsapp_business() {
        val pm = shadowOf(app.packageManager)
        for ((p, n) in listOf("com.whatsapp.w4b" to "WhatsApp Business")) pm.installPackage(android.content.pm.PackageInfo().apply { packageName = p; applicationInfo = android.content.pm.ApplicationInfo().apply { packageName = p; nonLocalizedLabel = n; name = n } })
        file.metti("IMG-20261219-WA0004.jpg", oggi, "Android/media/com.whatsapp.w4b/WhatsApp Business/Media/WhatsApp Business Images/")
        file.metti("DOC-1.pdf", oggi, "Android/media/com.whatsapp.w4b/WhatsApp Business/Media/WhatsApp Business Documents/", byte = FileDiProva.pdf("Preventivo ringhiera"))
        file.metti("IMG_1.jpg", oggi, "DCIM/Camera/")
        accendi()
        for (f in listOf("foto da whatsapp", "foto whatsapp", "foto da whatsapp business", "pdf di whatsapp", "foto di oggi")) { scrivi(f); dillo("h «$f» ${testi()}") }
    }

    @Test
    fun i_nascosto_e_annullato_vecchio() {
        file.metti("DOC_1.pdf", oggi.minusDays(30), byte = FileDiProva.pdf("Referto delle analisi"))
        accendi()
        runBlocking { trovafile.indice.leggi(soloNuovi = false) }
        scrivi("referto")
        dillo("i1 ${testi()}")
        riga("DOC_1.pdf").performTouchInput { longClick() }
        riga("Non mostrarlo più").performClick()
        aspetta("sparito") { !siLegge("DOC_1.pdf") }
        dillo("i2 ${testi()} ${filo.cose}")
        runBlocking { filo.annulla(filo.eventi.single().id) }
        Thread.sleep(2500); schermo.waitForIdle()
        scrivi("referto ")
        dillo("i3 dopo annulla, un minuto dopo: ${testi()} letti=${trovafile.indice.aChePunto()}")
    }
}
