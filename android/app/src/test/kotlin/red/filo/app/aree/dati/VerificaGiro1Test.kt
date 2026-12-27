package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.zip.ZipFile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.ServiziVeri
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAnnulla

/** Prove del giro 1 della verifica di #3575. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConDati::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro1Test {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private lateinit var contesto: Context
    private lateinit var servizi: ServiziVeri
    private lateinit var cartella: File
    private lateinit var copia: File
    private val lavori get() = servizi.lavoriSuiDati

    @Before
    fun prima() {
        contesto = schermo.activity.applicationContext
        servizi = (schermo.activity.application as FiloApp).servizi
        cartella = File(contesto.cacheDir, "prova").apply { mkdirs() }
        copia = File(cartella, "Filo.zip")
    }

    @After
    fun dopo() { Cancellazione.esito = null }

    private fun notifica(numero: Int, quando: Long = 1_790_000_000_000 + numero * 1_000L, chiave: String = "0|it.chat|$numero") = RigaNotifica(
        chiave = chiave, pacchetto = "it.chat", canale = null, conversazione = "Calcetto", mittente = "Persona $numero", titolo = null,
        testo = "ci vediamo alle $numero davanti al bar?", coperta = false, quando = quando,
    )

    private suspend fun notifiche(quante: Int) = servizi.archivio.useWriterConnection { it.immediateTransaction { repeat(quante) { n -> servizi.archivio.notifiche().aggiungi(notifica(n)) } } }
    private suspend fun tutte() = servizi.archivio.notifiche().fra(0, Long.MAX_VALUE).first()
    private fun salva(): Salvataggio = runBlocking { lavori.salva(Uri.fromFile(copia)); lavori.aspetta(); lavori.salvataggio.value }
    private fun leggi(): Rimessa = runBlocking { lavori.leggi(Uri.fromFile(copia)); lavori.aspetta(); lavori.rimessa.value }
    private fun aggiungi(): Rimessa = runBlocking { lavori.aggiungi(); lavori.aspetta(); lavori.rimessa.value }

    /** Come «Cancella tutto» e un nuovo avvio, tenendo la copia. */
    private fun telefonoVuoto() {
        val salvata = copia.readBytes()
        servizi.archivio.close()
        Cancellazione.riparti = {}
        runBlocking { lavori.cancellaTutto() }
        Cancellazione.completa(contesto)
        listOf("impostazioni", "copia_dei_dati").forEach(contesto::deleteSharedPreferences)
        cartella.mkdirs()
        copia.writeBytes(salvata)
        servizi = ServiziVeri(contesto, (contesto as FiloApp).servizi.aree.let { listOf(Dati) })
    }

    private fun apri(schermata: String, argomento: String? = null) { schermo.runOnUiThread { servizi.navigazione.apri(schermata, argomento) }; schermo.waitForIdle() }
    private fun siVede(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty()
    private fun aspettaChiusa(testo: String) = schermo.waitUntil(20_000) { siVede(testo) }

    // ── r1: la copia che non c'è più ───────────────────────────────────────

    @Test
    fun `r1 con la copia al suo posto Cancella tutto dice che i dati sono salvati`() {
        runBlocking { notifiche(5) }
        assertTrue(salva() is Salvataggio.Fatto)
        apri(SCHERMATA_CANCELLA)
        aspettaChiusa("I dati sono già salvati")
    }

    @Test
    fun `r1 tolta la copia dal telefono, Cancella tutto propone di salvare`() {
        runBlocking { notifiche(5) }
        assertTrue(salva() is Salvataggio.Fatto)
        assertTrue(copia.delete())
        apri(SCHERMATA_CANCELLA)
        aspettaChiusa("Sparisce")
        schermo.waitUntil(20_000) { lavori.contenuto.value != null }
        schermo.waitForIdle()
        assertTrue("il file non c'è più: si deve poter salvare prima", siVede("Prima salva i dati"))
        assertTrue("e non si dice che i dati sono salvati", !siVede("I dati sono già salvati"))
    }

    @Test
    fun `r1 sostituita la copia e fermato a metà, Cancella tutto propone di salvare`() = runBlocking {
        notifiche(5_000)
        assertTrue(salva() is Salvataggio.Fatto)
        launch(Dispatchers.Unconfined) { lavori.salvataggio.first { it is Salvataggio.InCorso && it.a.quanto > 0 }; lavori.ferma() }
        salva()
        assertEquals("la copia di prima è stata svuotata", 0L, copia.length())
        apri(SCHERMATA_CANCELLA)
        aspettaChiusa("Sparisce")
        lavori.conta().join()
        schermo.waitForIdle()
        assertTrue("la copia è vuota: si deve poter salvare prima", siVede("Prima salva i dati"))
    }

    // ── r2: Annulla appena compare ─────────────────────────────────────────

    @Test
    fun `r2 Annulla premuto appena compare annulla`() {
        runBlocking { notifiche(20) }
        salva()
        telefonoVuoto()
        leggi()
        var esito: EsitoAnnulla? = null
        runBlocking {
            launch(Dispatchers.Unconfined) {
                val fatta = lavori.rimessa.first { it is Rimessa.Fatta } as Rimessa.Fatta
                esito = servizi.filo.annulla(fatta.evento)
            }
            lavori.aggiungi()
            lavori.aspetta()
        }
        assertEquals(EsitoAnnulla.ANNULLATA, esito)
        assertEquals(0, runBlocking { tutte() }.size)
    }

    // ── r3: due lavori insieme ─────────────────────────────────────────────

    @Test
    fun `r3 un salvataggio chiesto mentre si rimette non si perde in silenzio`() = runBlocking {
        notifiche(5_000)
        salva()
        telefonoVuoto()
        leggi()
        val altra = File(cartella, "altra.zip").apply { writeBytes(ByteArray(0)) }
        launch(Dispatchers.Unconfined) { lavori.rimessa.first { it is Rimessa.InCorso && it.a.quanto > 0 }; lavori.salva(Uri.fromFile(altra)) }
        lavori.aggiungi()
        lavori.aspetta()
        val stato = lavori.salvataggio.value
        assertTrue("è rimasto un file vuoto col nome di una copia, e la schermata non dice niente: $stato, ${altra.length()} byte", altra.length() > 0 || stato is Salvataggio.NonRiuscito)
    }

    // ── r4: dopo una rimessa, l'ultima notifica con quella chiave ──────────

    @Test
    fun `r4 dopo una rimessa l'ultima notifica di una chat resta quella di adesso`() = runBlocking {
        servizi.archivio.notifiche().aggiungi(notifica(1, quando = 1_780_000_000_000, chiave = "0|it.chat|7|gruppo|10100"))
        salva()
        telefonoVuoto()
        servizi.archivio.notifiche().aggiungi(notifica(2, quando = 1_790_000_000_000, chiave = "0|it.chat|7|gruppo|10100"))
        leggi()
        aggiungi()
        assertEquals(2, tutte().size)
        assertEquals("quella nella tendina adesso", 1_790_000_000_000, servizi.archivio.notifiche().ultima("0|it.chat|7|gruppo|10100")!!.quando)
    }

    // ── r5: una frase in attesa con dentro una chiave ──────────────────────

    @Test
    fun `r5 una frase in attesa con una chiave dentro non raddoppia`() = runBlocking {
        servizi.archivio.frasi().aggiungi(RigaFrase(testo = "sk-ant-inventata0123456789abcdef", allegati = "[]", scritta = 1_790_000_000_123, evento = null, perche = ErroreModello.CHIAVE))
        salva()
        val anteprima = (leggi() as Rimessa.DaConfermare).anteprima
        assertTrue("sullo stesso telefono non c'è niente da aggiungere: ${anteprima.novita.ilResto()}", anteprima.niente)
    }

    // ── r6: «sono come prima» ──────────────────────────────────────────────

    @Test
    fun `r6 se dice che i dati sono come prima, sono come prima`() = runBlocking {
        notifiche(20)
        salva()
        telefonoVuoto()
        leggi()
        // Il giornale non si può scrivere: come con lo spazio che finisce lì.
        File(contesto.noBackupFilesDir, "ultima-rimessa.db/occupato").mkdirs()
        val esito = aggiungi()
        println("r6: $esito ${(esito as? Rimessa.NonRiuscita)?.frase} righe=${tutte().size}")
        assertTrue("«${(esito as? Rimessa.NonRiuscita)?.frase}» con ${tutte().size} notifiche entrate", esito is Rimessa.Fatta || tutte().isEmpty())
    }

    // ── r7: chi esce mentre salva ──────────────────────────────────────────

    @Test
    fun `r7 un salvataggio finito mentre si era via non blocca quello dopo`() {
        runBlocking { notifiche(5_000) }
        apri(SCHERMATA_SALVA)
        runBlocking {
            launch(Dispatchers.Unconfined) { lavori.salvataggio.first { it is Salvataggio.InCorso && it.a.quanto > 0 }; schermo.runOnUiThread { servizi.navigazione.allaBase() } }
            lavori.salva(Uri.fromFile(copia))
        }
        schermo.waitForIdle()
        runBlocking { lavori.aspetta() }
        // Giorni dopo, con altre notifiche.
        runBlocking { servizi.archivio.notifiche().aggiungi(notifica(9_999)) }
        apri(SCHERMATA_CANCELLA)
        aspettaChiusa("Prima salva i dati")
        schermo.onNodeWithText("Prima salva i dati").performClick()
        schermo.waitForIdle()
        println("r7 pila: ${servizi.navigazione.pila.value}")
        assertTrue("toccato «Prima salva i dati» si può scegliere dove", siVede("Scegli dove salvarlo"))
    }

    // ── esplorazione ───────────────────────────────────────────────────────

    @Test
    fun `x misure con centomila`() = runBlocking {
        notifiche(100_000)
        suspend fun ms(cosa: suspend () -> Unit): Long { val da = System.nanoTime(); cosa(); return (System.nanoTime() - da) / 1_000_000 }
        println("x salva ${ms { salva() }} ms, zip ${copia.length()}, conta ${ms { lavori.conta().join() }} ms")
        println("x stima ${lavori.contenuto.value!!.byte} db ${contesto.getDatabasePath("filo.db").length()}")
        println("x crudo ${ZipFile(copia).use { z -> z.entries().asSequence().sumOf { it.size } }}")
        telefonoVuoto()
        println("x leggi ${ms { leggi() }} ms, appoggio ${File(contesto.cacheDir, "dati/copia.db").length()}")
        println("x aggiungi ${ms { aggiungi() }} ms, giornale ${File(contesto.noBackupFilesDir, "ultima-rimessa.db").length()} db ${contesto.getDatabasePath("filo.db").length()} wal ${contesto.getDatabasePath("filo.db-wal").length()}")
        println("x conta ${ms { lavori.conta().join() }} ms")
        println("x rileggi ${ms { leggi() }} ms")
    }

    @Test
    fun `x testi strani vanno e tornano`() = runBlocking {
        val testi = listOf("", "   ", "\u0000a\u0000", "<b>ciao</b>", "👩‍👩‍👧‍👦".repeat(500), "riga\r\nriga\u2028x", "\\\"'", "a".repeat(2_000_000), "\uD83D", "مرحبا 你好", "{\"a\":1}")
        testi.forEachIndexed { i, t -> servizi.archivio.notifiche().aggiungi(notifica(i, quando = listOf(0L, -5L, Long.MAX_VALUE / 4, 253_402_300_800_000)[i % 4] + i).copy(testo = t, titolo = t.take(50))) }
        testi.filter { it.isNotEmpty() }.forEach { servizi.filo.aggiungi(CosaNelFilo.Domanda(it)) }
        val prima = tutteSempre()
        assertTrue("${(salva() as? Salvataggio.NonRiuscito)?.frase}", lavori.salvataggio.value is Salvataggio.Fatto)
        telefonoVuoto()
        val letta = leggi()
        assertTrue("${(letta as? Rimessa.Rifiutata)?.frase}", letta is Rimessa.DaConfermare)
        aggiungi()
        assertEquals(prima, tutteSempre())
    }

    private suspend fun tutteSempre() = servizi.archivio.notifiche().fra(Long.MIN_VALUE, Long.MAX_VALUE).first()
}
