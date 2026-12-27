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
import red.filo.app.comune.Area
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.ErroreModello

class AppDelGiro1 : FiloApp() {
    override val elenco = listOf<Area>(Dati)
}

/** I rilievi del giro 1. La lancia giro1-r1-dati-sul-telefono.spec.mjs, che la mette fra le prove dell'app e poi la toglie. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppDelGiro1::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro1Test {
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
        servizi = ServiziVeri(contesto, listOf(Dati))
    }

    private fun apri(schermata: String) { schermo.runOnUiThread { servizi.navigazione.apri(schermata) }; schermo.waitForIdle() }
    private fun siVede(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty()
    private fun aspetta(testo: String) = schermo.waitUntil(20_000) { siVede(testo) }

    @Test
    fun `r1 tolta la copia dal telefono, Cancella tutto propone di salvare`() {
        runBlocking { notifiche(5) }
        assertTrue(salva() is Salvataggio.Fatto)
        assertTrue(copia.delete())
        apri(SCHERMATA_CANCELLA)
        aspetta("Sparisce")
        schermo.waitUntil(20_000) { lavori.contenuto.value != null }
        schermo.waitForIdle()
        assertTrue("il file non c'è più: si deve poter salvare prima", siVede("Prima salva i dati"))
    }

    @Test
    fun `r1 fermato mentre sostituisce la copia di prima, Cancella tutto propone di salvare`() = runBlocking {
        notifiche(5_000)
        assertTrue(salva() is Salvataggio.Fatto)
        launch(Dispatchers.Unconfined) { lavori.salvataggio.first { it is Salvataggio.InCorso && it.a.quanto > 0 }; lavori.ferma() }
        salva()
        apri(SCHERMATA_CANCELLA)
        aspetta("Sparisce")
        lavori.conta().join()
        schermo.waitForIdle()
        assertTrue("la copia di prima è stata tolta: si deve poter salvare", copia.length() > 0 || siVede("Prima salva i dati"))
    }

    @Test
    fun `r2 un salvataggio finito mentre si era via non si mette davanti a quello dopo`() {
        runBlocking { notifiche(100_000) }
        apri(SCHERMATA_SALVA)
        lavori.salva(Uri.fromFile(copia))
        // Il tasto casa, con Filo che è la casa.
        schermo.runOnUiThread { servizi.navigazione.allaBase() }
        schermo.waitForIdle()
        assertTrue("il salvataggio va avanti da solo", lavori.alLavoro)
        runBlocking { lavori.aspetta() }
        // Giorni dopo, con altre notifiche.
        runBlocking { servizi.archivio.notifiche().aggiungi(notifica(9_999)) }
        apri(SCHERMATA_CANCELLA)
        aspetta("Prima salva i dati")
        schermo.onNodeWithText("Prima salva i dati").performClick()
        schermo.waitForIdle()
        assertTrue("toccato «Prima salva i dati» si può scegliere dove", siVede("Scegli dove salvarlo"))
    }

    @Test
    fun `r3 un salvataggio chiesto mentre si rimette non si perde in silenzio`() = runBlocking {
        notifiche(5_000)
        salva()
        telefonoVuoto()
        leggi()
        // Il file vuoto lo crea Android appena si sceglie il posto.
        val altra = File(cartella, "altra.zip").apply { writeBytes(ByteArray(0)) }
        launch(Dispatchers.Unconfined) { lavori.rimessa.first { it is Rimessa.InCorso && it.a.quanto > 0 }; lavori.salva(Uri.fromFile(altra)) }
        lavori.aggiungi()
        lavori.aspetta()
        val stato = lavori.salvataggio.value
        assertTrue("la copia è vuota (${altra.length()} byte) e la schermata non dice niente", altra.length() > 0 || stato is Salvataggio.NonRiuscito || lavori.alLavoro)
    }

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

    @Test
    fun `r5 una frase in attesa con una chiave dentro non raddoppia`() = runBlocking {
        servizi.archivio.frasi().aggiungi(RigaFrase(testo = "sk-ant-inventata0123456789abcdef", allegati = "[]", scritta = 1_790_000_000_123, evento = null, perche = ErroreModello.CHIAVE))
        salva()
        val anteprima = (leggi() as Rimessa.DaConfermare).anteprima
        assertTrue("sullo stesso telefono non c'è niente da aggiungere: ${anteprima.novita.ilResto()}", anteprima.niente)
    }

    @Test
    fun `r6 se dice che i dati sono come prima, sono come prima`() = runBlocking {
        notifiche(20)
        salva()
        telefonoVuoto()
        leggi()
        // Il file che serve ad «Annulla» non si può scrivere: come con lo spazio che finisce lì.
        File(contesto.noBackupFilesDir, "ultima-rimessa.db/occupato").mkdirs()
        val esito = aggiungi()
        assertTrue("«${(esito as? Rimessa.NonRiuscita)?.frase}» con ${tutte().size} notifiche entrate", esito is Rimessa.Fatta || tutte().isEmpty())
    }
}
