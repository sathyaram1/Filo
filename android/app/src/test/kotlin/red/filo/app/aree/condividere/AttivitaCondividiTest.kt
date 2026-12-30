package red.filo.app.aree.condividere

import android.app.Application
import android.app.role.RoleManager
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Looper
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.chiedi.Chiedi
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.AREE_SENZA_INTERNET
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.ferma
import red.filo.app.comune.senzaAvvio

class ConCondividere : FiloApp() {
    override val elenco = listOf(Casa, Ricerca, Condividere, Chiedi.senzaAvvio())
}

/** Parte solo quella che accende la voce nel menu «Condividi». */
class ConLeAltreFerme : FiloApp() {
    override val elenco = AREE_SENZA_INTERNET.map { if (it === Condividere) it else it.senzaAvvio() }
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConCondividere::class, qualifiers = "w411dp-h891dp-mdpi")
class AttivitaCondividiTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi get() = (app as FiloApp).servizi
    private val nellaBarra get() = servizi.bozza.contenuto.value.allegati

    @After
    fun chiudi() = (app as FiloApp).ferma()

    private fun arriva(azione: String, riempi: Intent.() -> Unit) =
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(azione).apply(riempi))

    private fun file(nome: String, contenuto: String): Uri =
        "content://altra.app/$nome".toUri().also { shadowOf(app.contentResolver).registerInputStreamSupplier(it) { contenuto.byteInputStream() } }

    @Test
    fun `un testo o un link arriva nella barra con la tastiera già sul campo`() {
        val casi = listOf(
            Triple(Intent.ACTION_SEND, Intent.EXTRA_TEXT to "Ci vediamo alle 9 da https://esempio.it, va bene?", Allegato.Testo("Ci vediamo alle 9 da https://esempio.it, va bene?")),
            Triple(Intent.ACTION_SEND, Intent.EXTRA_TEXT to "Una ricetta: https://esempio.it/torta", Allegato.Link("https://esempio.it/torta", "Una ricetta")),
            Triple(Intent.ACTION_PROCESS_TEXT, Intent.EXTRA_PROCESS_TEXT to "scelto qui", Allegato.Testo("scelto qui")),
        )
        for ((azione, extra, atteso) in casi) {
            arriva(azione) { setType("text/plain").putExtra(extra.first, extra.second) }.use {
                schermo.waitForIdle()
                assertEquals(listOf(atteso), nellaBarra)
                schermo.onNode(hasSetTextAction()).assertIsFocused()
                servizi.bozza.togli(atteso)
            }
        }
    }

    /** Android invita chi condivide un link a metterci una miniatura per il menu «Condividi», e i browser lo fanno. */
    @Test
    fun `un link non si porta dietro la miniatura, e una nota tiene il suo titolo`() {
        val miniatura = ClipData.newRawUri("", file("favicon", "GIF8"))
        val casi = listOf<Pair<Intent.() -> Unit, Allegato>>(
            Pair({ putExtra(Intent.EXTRA_TEXT, "https://esempio.it/affitti").putExtra(Intent.EXTRA_TITLE, "Affitti").clipData = miniatura }, Allegato.Link("https://esempio.it/affitti", "Affitti")),
            Pair({ putExtra(Intent.EXTRA_TEXT, "Guarda qui https://esempio.it/affitti").putExtra(Intent.EXTRA_SUBJECT, "Affitti") }, Allegato.Link("https://esempio.it/affitti", "Affitti · Guarda qui")),
            Pair({ putExtra(Intent.EXTRA_TEXT, "latte\nuova").putExtra(Intent.EXTRA_SUBJECT, "Spesa per sabato") }, Allegato.Testo("Spesa per sabato\nlatte\nuova")),
            Pair({ putExtra(Intent.EXTRA_TEXT, "Spesa per sabato\nlatte").putExtra(Intent.EXTRA_SUBJECT, "Spesa per sabato") }, Allegato.Testo("Spesa per sabato\nlatte")),
            Pair({ putExtra(Intent.EXTRA_TEXT, "").putExtra(Intent.EXTRA_SUBJECT, "Chiamare Anna") }, Allegato.Testo("Chiamare Anna")),
        )
        for ((riempi, atteso) in casi) {
            arriva(Intent.ACTION_SEND) { setType("text/plain").riempi() }.use {
                schermo.waitForIdle()
                assertEquals(listOf(atteso), nellaBarra)
                servizi.bozza.togli(nellaBarra)
            }
        }
        // Più note insieme sono un elenco, e il titolo dell'elenco non è di nessuna.
        arriva(Intent.ACTION_SEND_MULTIPLE) { setType("text/plain").putCharSequenceArrayListExtra(Intent.EXTRA_TEXT, arrayListOf<CharSequence>("latte", "https://esempio.it/torta")).putExtra(Intent.EXTRA_SUBJECT, "2 note") }.use {
            schermo.waitForIdle()
            assertEquals(listOf(Allegato.Testo("latte"), Allegato.Link("https://esempio.it/torta")), nellaBarra)
            servizi.bozza.togli(nellaBarra)
        }
        // Senza un testo, ciò che sta lì è la cosa condivisa.
        arriva(Intent.ACTION_SEND) { setType("image/gif").clipData = miniatura }.use {
            schermo.waitForIdle()
            assertEquals(1, nellaBarra.size)
        }
    }

    @Test
    fun `uscire mentre si copia non perde il file, e poi si ritrova l'app di prima`() {
        val via = CountDownLatch(1)
        val lento = "content://altra.app/lento.txt".toUri()
        shadowOf(app.contentResolver).registerInputStreamSupplier(lento) { via.await(); "tutto intero".byteInputStream() }
        arriva(Intent.ACTION_SEND) { setType("text/plain").putExtra(Intent.EXTRA_STREAM, lento) }.use { finestra ->
            lateinit var sua: AttivitaCondividi
            finestra.onActivity { sua = it }
            finestra.moveToState(Lifecycle.State.CREATED)
            shadowOf(Looper.getMainLooper()).idle()
            assertFalse("il permesso di leggere il file finirebbe con lei", sua.isFinishing)
            via.countDown()
            runBlocking { Condividere.argomentiDi(servizi).finiteLeCopie() }
            schermo.waitUntil(10_000) { shadowOf(Looper.getMainLooper()).idle(); sua.isFinishing }
        }
        val lasciato = FrasiAMeta(app).tutte.single().allegati.single()
        assertEquals("tutto intero", Condividere.argomentiDi(servizi).copia(lasciato.chi).readText())
    }

    @Test
    @Config(application = ConLeAltreFerme::class)
    fun `indietro torna all'app di prima anche quando Filo è la casa del telefono`() {
        shadowOf(app.getSystemService(RoleManager::class.java)).addHeldRole("android.app.role.HOME")
        assertEquals(StatoPermesso.DATO, servizi.permessi.stato(Permesso.CASA))
        arriva(Intent.ACTION_SEND) { setType("text/plain").putExtra(Intent.EXTRA_TEXT, "ciao") }.use { finestra ->
            lateinit var sua: AttivitaCondividi
            finestra.onActivity { sua = it }
            // Il primo mette da parte ciò che era nella barra, il secondo esce.
            repeat(2) {
                schermo.waitForIdle()
                schermo.runOnUiThread { sua.onBackPressedDispatcher.onBackPressed() }
            }
            schermo.waitUntil(5_000) { sua.isFinishing }
        }
    }

    @Test
    fun `ciò che si condivide dal filo l'altra app lo legge`() {
        // Chi dà i file ricorda le cartelle dell'app di un'altra prova: ricomincia da questa.
        val autorita = app.packageName + ArgomentiVeri.AUTORITA
        FileProvider().attachInfo(app, app.packageManager.resolveContentProvider(autorita, PackageManager.GET_META_DATA)!!)
        val argomenti = Condividere.argomentiDi(servizi)
        argomenti.accogli(file("lettera.txt", "gentile cliente"), "text/plain")
        runBlocking { argomenti.finiteLeCopie() }
        argomenti.voci(nellaBarra.single()).single { it.testo == "Condividi" }.alTocco()
        val mandato = IntentCompat.getParcelableExtra(shadowOf(app).nextStartedActivity, Intent.EXTRA_INTENT, Intent::class.java)!!
        assertTrue("col permesso di leggerlo", mandato.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        val indirizzo = mandato.clipData!!.getItemAt(0).uri
        assertEquals("gentile cliente", app.contentResolver.openInputStream(indirizzo)!!.use { it.readBytes().decodeToString() })
    }

    @Test
    fun `un gruppo misto entra tutto, e ciò che non si sa leggere lo dice da sé`() {
        val insieme = arrayListOf(file("spesa.txt", "latte"), file("gita.mp4", "\u0000\u0000\u0000\u0018ftypisom"), file("note.md", "# uno"))
        arriva(Intent.ACTION_SEND_MULTIPLE) { setType("*/*").putParcelableArrayListExtra(Intent.EXTRA_STREAM, insieme) }.use {
            schermo.waitUntil(10_000) { nellaBarra.count { (it as? Allegato.File)?.pagine == 1 } == 2 && servizi.bozza.stati.value.size == 1 }
            assertEquals(listOf("spesa.txt", "gita.mp4", "note.md"), nellaBarra.map { (it as Allegato.File).nome })
            schermo.onNodeWithContentDescription("spesa.txt", substring = true).assertIsDisplayed()
            schermo.onNodeWithContentDescription("Il video non lo so leggere", substring = true).assertIsDisplayed()
        }
    }

    @Test
    fun `un'altra app non può far leggere a Filo i file di Filo`() {
        val segreto = File(app.filesDir, "segreto.txt").apply { writeText("la chiave") }
        val tentativi = listOf(Uri.fromFile(segreto), "content://${app.packageName}.argomenti/copie/segreto.txt".toUri(), "content://0@${app.packageName}.argomenti/x".toUri())
        arriva(Intent.ACTION_SEND_MULTIPLE) { setType("text/plain").putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(tentativi)) }.use {
            schermo.waitForIdle()
            assertEquals(3, nellaBarra.size)
            assertTrue(nellaBarra.none { servizi.bozza.siUsa(it) || Condividere.argomentiDi(servizi).copia(it.chi).exists() })
        }
    }

    @Test
    fun `una condivisione vuota o rovinata non chiude Filo`() {
        arriva(Intent.ACTION_SEND) { setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, "non è un indirizzo") }.use {
            schermo.waitForIdle()
            assertTrue(nellaBarra.isNotEmpty() && nellaBarra.none(servizi.bozza::siUsa))
        }
    }
}
