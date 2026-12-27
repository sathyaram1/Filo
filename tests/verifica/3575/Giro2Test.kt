package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.flow.first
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
    private lateinit var copia: File
    private val lavori get() = servizi.lavoriSuiDati

    @Before
    fun prima() {
        contesto = schermo.activity.applicationContext
        servizi = (schermo.activity.application as FiloApp).servizi
        copia = File(File(contesto.cacheDir, "prova").apply { mkdirs() }, "Filo.zip")
    }

    @After
    fun dopo() { Cancellazione.esito = null }

    private fun notifica(numero: Int, giudizio: RigaNotifica.Giudizio? = null) = RigaNotifica(
        chiave = "0|it.chat|$numero", pacchetto = "it.chat", canale = null, conversazione = "Calcetto", mittente = "Persona $numero", titolo = null,
        testo = "ci vediamo alle $numero davanti al bar?", coperta = false, quando = 1_790_000_000_000 + numero * 1_000L, giudizio = giudizio,
    )

    private suspend fun notifiche(quante: Int) = servizi.archivio.useWriterConnection { it.immediateTransaction { repeat(quante) { n -> servizi.archivio.notifiche().aggiungi(notifica(n)) } } }
    private suspend fun tutte() = servizi.archivio.notifiche().fra(0, Long.MAX_VALUE).first()
    private fun salva(): Salvataggio = runBlocking { lavori.salva(Uri.fromFile(copia)); lavori.aspetta(); lavori.salvataggio.value }
    private fun siVede(testo: String) = schermo.onAllNodesWithText(testo).fetchSemanticsNodes().isNotEmpty()
    private fun apri(schermata: String) { schermo.runOnUiThread { servizi.navigazione.apri(schermata, AttivitaPrincipale.DA_UN_AVVISO) }; schermo.waitForIdle() }

    private fun apriCancella() {
        schermo.runOnUiThread { servizi.navigazione.apri(SCHERMATA_CANCELLA) }
        schermo.waitForIdle()
        runBlocking { lavori.conta().join() }
        schermo.waitForIdle()
    }

    /** Salva, svuota l'archivio e legge la copia: resta da toccare «Aggiungi». */
    private fun prontaDaAggiungere() {
        runBlocking { notifiche(20_000) }
        assertTrue(salva() is Salvataggio.Fatto)
        runBlocking {
            servizi.archivio.useWriterConnection { it.esegui("DELETE FROM notifiche") }
            lavori.leggi(Uri.fromFile(copia))
            lavori.aspetta()
        }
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
        val prima = copia.length()
        val pieno = object : Posti(contesto) { override fun libero(file: ParcelFileDescriptor) = 1_000L }
        Lavori(servizi, pieno).run { salva(Uri.fromFile(copia)); aspetta(); assertTrue(salvataggio.value is Salvataggio.NonRiuscito) }
        assertEquals("la copia che c'era", prima, copia.length())
    }

    @Test
    fun `r3 un doppio tocco su Annulla torna indietro di una schermata sola`() {
        prontaDaAggiungere()
        runBlocking { lavori.aggiungi(); lavori.aspetta() }
        apri(SCHERMATA_SALVA)
        apri(SCHERMATA_RIMETTI)
        repeat(2) { schermo.onNodeWithText("Annulla").performClick() }
        schermo.waitUntil(20_000) { runBlocking { tutte().isEmpty() } }
        Thread.sleep(1_000)
        schermo.waitForIdle()
        assertEquals(SCHERMATA_SALVA, servizi.navigazione.pila.value.last().schermata)
    }

    @Test
    fun `r4 un doppio tocco su Aggiungi dice com'è andata davvero`() {
        prontaDaAggiungere()
        apri(SCHERMATA_RIMETTI)
        // Il telefono occupato non ridisegna fra un tocco e l'altro.
        schermo.mainClock.autoAdvance = false
        schermo.onNodeWithText("Aggiungi").performTouchInput { click(); advanceEventTime(120); click() }
        schermo.mainClock.autoAdvance = true
        runBlocking { lavori.aspetta() }
        schermo.waitForIdle()
        assertEquals("la schermata dice: ${(lavori.rimessa.value as? Rimessa.NonRiuscita)?.frase}", 20_000 to true, runBlocking { tutte().size } to siVede("Annulla"))
    }
}
