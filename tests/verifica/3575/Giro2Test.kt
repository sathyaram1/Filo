package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.zip.ZipFile
import androidx.compose.ui.semantics.getOrNull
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
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola

class AppDelGiro2 : FiloApp() {
    override val elenco = listOf<Area>(Dati)
}

/** I rilievi del giro 2. La lancia giro2-r1-dati-sul-telefono.spec.mjs, che la mette fra le prove dell'app e poi la toglie. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppDelGiro2::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro2Test {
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

    private fun notifica(numero: Int, giudizio: RigaNotifica.Giudizio? = null, testo: String? = "ci vediamo alle $numero davanti al bar?") = RigaNotifica(
        chiave = "0|it.chat|$numero", pacchetto = "it.chat", canale = null, conversazione = "Calcetto", mittente = "Persona $numero", titolo = null,
        testo = testo, coperta = false, quando = 1_790_000_000_000 + numero * 1_000L, giudizio = giudizio,
    )

    private suspend fun notifiche(quante: Int) = servizi.archivio.useWriterConnection { it.immediateTransaction { repeat(quante) { n -> servizi.archivio.notifiche().aggiungi(notifica(n)) } } }
    private suspend fun tutte() = servizi.archivio.notifiche().fra(0, Long.MAX_VALUE).first()
    private suspend fun togliTutte() = tutte().forEach { servizi.archivio.notifiche().togli(it.id) }
    private fun salva(): Salvataggio = runBlocking { lavori.salva(Uri.fromFile(copia)); lavori.aspetta(); lavori.salvataggio.value }
    private fun leggi(): Rimessa = runBlocking { lavori.leggi(Uri.fromFile(copia)); lavori.aspetta(); lavori.rimessa.value }
    private fun siVede(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty()
    private fun apri(schermata: String) { schermo.runOnUiThread { servizi.navigazione.apri(schermata, "da_un_avviso") }; schermo.waitForIdle() }

    private fun apriCancella() {
        schermo.runOnUiThread { servizi.navigazione.apri(SCHERMATA_CANCELLA) }
        schermo.waitForIdle()
        runBlocking { lavori.conta().join() }
        schermo.waitForIdle()
    }

    @Test
    fun `r1a spostata un'etichetta dopo la copia, Cancella tutto propone di salvare`() {
        runBlocking {
            servizi.archivio.notifiche().aggiungi(notifica(1, RigaNotifica.Giudizio.DOVEVA_SUONARE))
            servizi.archivio.notifiche().aggiungi(notifica(2))
        }
        assertTrue(salva() is Salvataggio.Fatto)
        runBlocking {
            val (una, altra) = tutte()
            servizi.archivio.notifiche().aggiorna(una.copy(giudizio = null))
            servizi.archivio.notifiche().aggiorna(altra.copy(giudizio = RigaNotifica.Giudizio.DOVEVA_SUONARE))
        }
        apriCancella()
        assertTrue("l'etichetta nuova non è nella copia", siVede("Prima salva i dati"))
    }

    @Test
    fun `r1b cambiata una parola imparata dopo la copia, Cancella tutto propone di salvare`() {
        runBlocking { servizi.ricerca.impara("app", "it.mappe", Parola("strada", Origine.UTENTE)) }
        assertTrue(salva() is Salvataggio.Fatto)
        runBlocking {
            servizi.ricerca.dimentica("app", "it.mappe", "strada", Origine.UTENTE)
            servizi.ricerca.impara("app", "it.mappe", Parola("viaggi", Origine.UTENTE))
        }
        apriCancella()
        assertTrue("la parola nuova non è nella copia", siVede("Prima salva i dati"))
    }

    @Test
    fun `r2 senza posto per la copia nuova quella di prima resta`() = runBlocking {
        notifiche(200)
        assertTrue(salva() is Salvataggio.Fatto)
        val prima = copia.readBytes()
        val pieno = object : Posti(contesto) { override fun libero(file: ParcelFileDescriptor) = 1_000L }
        Lavori(servizi, pieno).run { salva(Uri.fromFile(copia)); aspetta(); assertTrue(salvataggio.value is Salvataggio.NonRiuscito) }
        assertEquals("la copia che c'era", prima.size.toLong(), copia.length())
    }

    @Test
    fun `r3 un doppio tocco su Aggiungi dice com'è andata davvero`() {
        runBlocking { notifiche(300) }
        salva()
        runBlocking { togliTutte() }
        leggi()
        apri(SCHERMATA_RIMETTI)
        schermo.mainClock.autoAdvance = false
        schermo.onNodeWithText("Aggiungi").performTouchInput { click(); advanceEventTime(120); click() }
        schermo.mainClock.autoAdvance = true
        runBlocking { lavori.aspetta() }
        schermo.waitForIdle()
        val quante = runBlocking { tutte().size }
        assertEquals("entrate 300 e la schermata dice: ${(lavori.rimessa.value as? Rimessa.NonRiuscita)?.frase}", 300 to true, quante to siVede("Annulla"))
    }

    @Test
    fun `r3b chiesto due volte dice com'è andata davvero`() {
        runBlocking { notifiche(300) }
        salva()
        runBlocking { togliTutte() }
        leggi()
        lavori.aggiungi()
        lavori.aggiungi()
        runBlocking { lavori.aspetta() }
        println("DUE ${lavori.rimessa.value} ${(lavori.rimessa.value as? Rimessa.NonRiuscita)?.frase} ${runBlocking { tutte().size }}")
    }

    @Test
    fun `r2b fermata sopra la copia di prima lo dice`() {
        runBlocking { notifiche(5_000) }
        salva()
        apri(SCHERMATA_SALVA)
        runBlocking {
            launch(Dispatchers.Unconfined) { lavori.salvataggio.first { it is Salvataggio.InCorso && it.a.quanto > 0 }; lavori.fermaSalvataggio() }
            lavori.salva(Uri.fromFile(copia))
            lavori.aspetta()
        }
        schermo.waitForIdle()
        println("FERMATA copia ${copia.length()} byte, ${lavori.salvataggio.value}, il comando com'era: ${siVede("Scegli dove salvarlo")}")
        assertEquals(1, schermo.onAllNodesWithText("Scegli dove salvarlo").fetchSemanticsNodes().size)
        val testi = schermo.onAllNodesWithText("", substring = true).fetchSemanticsNodes().map { n -> n.config.getOrNull(androidx.compose.ui.semantics.SemanticsProperties.Text)?.joinToString(" / ") }
        println("FERMATA schermata $testi")
    }

    @Test
    fun `r4 un doppio tocco su Annulla torna indietro di una schermata sola`() {
        runBlocking { notifiche(20_000) }
        salva()
        runBlocking { servizi.archivio.useWriterConnection { it.esegui("DELETE FROM notifiche") } }
        apri(SCHERMATA_SALVA)
        leggi()
        runBlocking { lavori.aggiungi(); lavori.aspetta() }
        apri(SCHERMATA_RIMETTI)
        schermo.mainClock.autoAdvance = false
        schermo.onNodeWithText("Annulla").performTouchInput { click(); advanceEventTime(120); click() }
        schermo.mainClock.autoAdvance = true
        schermo.waitUntil(20_000) { runBlocking { tutte().isEmpty() } }
        Thread.sleep(1_000)
        schermo.waitForIdle()
        assertEquals(SCHERMATA_SALVA, servizi.navigazione.pila.value.last().schermata)
    }

    @Test
    fun `r5 un allegato`() = runBlocking {
        servizi.filo.aggiungi(CosaNelFilo.Domanda("cosa c'è scritto?", listOf(Allegato.Immagine("content://galleria/12", "image/jpeg"))))
        salva()
        ZipFile(copia).use { zip -> zip.entries().asSequence().forEach { println("FILE ${it.name} ${it.size}") } }
        println(ZipFile(copia).use { z -> z.getInputStream(z.getEntry("filo.json")).readBytes().decodeToString() }.take(2500))
        println(ZipFile(copia).use { z -> z.getInputStream(z.getEntry("eventi.jsonl")).readBytes().decodeToString() })
    }

    @Test
    fun `r6 testi strani`() = runBlocking {
        val testi = listOf(null, "", "   ", "<b>ciao</b><script>x</script>", "👩‍👩‍👧 \uD83D", "a\u0000b", "è\r\n\t\\\"", "x".repeat(3_000_000), "null", "[chiave tolta]", "\u2028")
        testi.forEachIndexed { i, t -> servizi.archivio.notifiche().aggiungi(notifica(i, testo = t)) }
        for (q in listOf(0L, -62_000_000_000_000L, -1L, 253_402_300_800_000L, 9_000_000_000_000_000L)) servizi.archivio.notifiche().aggiungi(notifica(90).copy(quando = q, chiave = "q$q"))
        val c = suspend { servizi.archivio.useWriterConnection { it.usePrepared("SELECT chiave, quando, testo FROM notifiche ORDER BY chiave") { s -> buildList { while (s.step()) add(Triple(s.getText(0), s.getLong(1), if (s.isNull(2)) null else s.getText(2))) } } } }
        val prima = c()
        val s = salva()
        println("STRANI salva ${(s as? Salvataggio.Fatto)?.frase} ${(s as? Salvataggio.NonRiuscito)?.frase}")
        println("STRANI rileggi ${(leggi() as? Rimessa.DaConfermare)?.anteprima?.niente}")
        servizi.archivio.useWriterConnection { it.esegui("DELETE FROM notifiche") }
        leggi(); lavori.aggiungi(); lavori.aspetta()
        println("STRANI rimessa ${(lavori.rimessa.value as? Rimessa.Fatta)?.frase} ${(lavori.rimessa.value as? Rimessa.Rifiutata)?.frase}")
        val dopo = c()
        prima.zip(dopo).forEach { (a, b) -> if (a != b) println("STRANI diverso ${a.toString().take(80)} / ${b.toString().take(80)}") }
        assertEquals(prima.size, dopo.size)
    }

    @Test
    fun `r7 misure e tempi`() = runBlocking {
        val parole = "ciao domani ci vediamo alle otto davanti alla scuola porta il pallone grazie mille a dopo non posso ho il turno chi viene sabato cena da noi portate qualcosa".split(" ")
        val caso = java.util.Random(1)
        servizi.archivio.useWriterConnection { it.immediateTransaction { repeat(100_000) { n -> servizi.archivio.notifiche().aggiungi(notifica(n, testo = List(3 + caso.nextInt(20)) { parole[caso.nextInt(parole.size)] }.joinToString(" "))) } } }
        fun ms(cosa: () -> Unit): Long { val t = System.nanoTime(); cosa(); return (System.nanoTime() - t) / 1_000_000 }
        println("MISURE salva ${ms { salva() }} ms; vero ${copia.length()} stimato ${lavori.contenuto.value!!.byte}")
        servizi.archivio.useWriterConnection { it.esegui("DELETE FROM notifiche") }
        println("MISURE leggi ${ms { leggi() }} ms")
        println("MISURE aggiungi ${ms { runBlocking { lavori.aggiungi(); lavori.aspetta() } }} ms")
        println("MISURE annulla ${ms { runBlocking { servizi.filo.annulla((lavori.rimessa.value as Rimessa.Fatta).evento!!) } }} ms")
        assertEquals(0, tutte().size)
    }
}
