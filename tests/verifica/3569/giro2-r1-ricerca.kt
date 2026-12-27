package red.filo.app.aree.ricerca

import android.app.Application
import android.content.Intent
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

/**
 * Verifica #3569, giro 2. Gradle non legge questa cartella: per correrle si copia il file in
 * android/app/src/test/kotlin/red/filo/app/aree/ricerca/ col nome VerificaGiro2Test.kt e si lancia
 * `node scripts/android.mjs test --tests '*VerificaGiro2*'`; poi la copia si toglie.
 */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class VerificaGiro2Test {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val telefono = TelefonoDiProva(app)
    private val servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca))
    private val cercatore get() = servizi.aree.risultati as Cercatore
    private val barra get() = schermo.onNodeWithContentDescription(SCRIVI_A_FILO)
    private fun riga(testo: String) = schermo.onNodeWithText(testo)
    private val partito: Intent? get() = shadowOf(app).nextStartedActivity
    private fun scelte() = runBlocking { servizi.archivio.scelte().di(Dove.RICERCA).first() }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 20_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun accendi() {
        with(telefono) {
            for ((n, p) in listOf("WhatsApp" to "com.whatsapp", "Meteo" to "finta.meteo", "Mappe finte" to "finta.mappe", "Govinfo" to "finta.gov")) installa(n, p)
            rubrica.aggiungi("bruni", "Giulia Bruni", Rubrica.NUMERO to "+39 333 1112223", PROFILO_WHATSAPP to "x")
            rubrica.aggiungi("govinda", "Govinda Neri", Rubrica.NUMERO to "+39 333 1112224")
            rubrica.aggiungi("mamma", "Mamma", Rubrica.NUMERO to "+39 333 1112225")
        }
        servizi.permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza) { servizi.aree.schermate.first { it.nome == servizi.navigazione.pila.value.last().schermata }.contenuto(null) }
            }
        }
        aspetta("le fonti") { cercatore.cheSiChiama("Mappe finte") != null && cercatore.cheSiChiama("Giulia Bruni") != null }
    }

    private fun assestati() {
        aspetta("i risultati") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun scrivi(testo: String) { barra.performTextInput(testo); assestati() }
    private fun cambia(testo: String) { barra.performTextReplacement(testo); assestati() }
    private fun esci() = schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED).let {}
    private fun rientra() { schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED); schermo.waitForIdle() }
    private fun esciERientra() { esci(); rientra() }

    private fun indietro() {
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
    }

    private val lunga = "scrivi alla signora Bruni che arrivo tardi perché il furgone non parte e"

    // ---- i cinque rilievi del giro 1, coi loro passi ----

    @Test
    fun `chiuso1 la frase resta dopo una ricerca lasciata con indietro, uscendo, e da Informazioni`() {
        accendi()
        scrivi(lunga)
        esciERientra()
        barra.performClick()
        riga(lunga).assertIsDisplayed()
        scrivi("me")
        indietro()
        barra.performClick()
        assestati()
        riga(lunga).assertIsDisplayed()
        scrivi("ma")
        esciERientra()
        barra.performClick()
        assestati()
        riga(lunga).assertIsDisplayed()
        riga("ma").assertIsDisplayed()
        schermo.runOnUiThread { cercatore.telefono.informazioni(red.filo.app.comune.contratti.Apertura.App("finta.mappe", "x")) }
        scrivi("go")
        esciERientra()
        barra.performClick()
        assestati()
        riga(lunga).assertIsDisplayed()
    }

    @Test
    fun `chiuso2 tornando con la barra ancora attiva la frase a metà c'è, prima fra tutte`() {
        accendi()
        var mancate = 0
        for (n in 1..60) {
            if (n == 1) barra.performClick()
            scrivi("$lunga $n")
            esciERientra()
            aspetta("vuota") { cercatore.righe.value.contenuto.testo.isEmpty() }
            Thread.sleep(80); schermo.waitForIdle()
            val vista = cercatore.righe.value.frasi.firstOrNull()?.testo
            if (vista != "$lunga $n") { mancate++; println("GIRO $n vista=«$vista»") }
            riga("$lunga $n").assertIsDisplayed()
        }
        println("MANCATE $mancate su 60")
        assertEquals(0, mancate)
    }

    @Test
    fun `chiuso3 una ricerca a vuoto si registra intera per ogni strada`() {
        accendi()
        "fratello".indices.forEach { cambia("fratello".take(it + 1)) }
        for (n in 7 downTo 0) cambia("fratello".take(n))
        aspetta("registrata") { scelte().any { it.scelta == Gesto.ABBANDONATA } }
        assertEquals(listOf("fratello"), scelte().filter { it.scelta == Gesto.ABBANDONATA }.map { it.frase })
        "zucchine".indices.forEach { cambia("zucchine".take(it + 1)) }
        for (n in 7 downTo 1) cambia("zucchine".take(n))
        cambia("govin")
        riga("Govinda Neri").performClick()
        aspetta("aperta") { scelte().any { it.scelta == Gesto.APERTA } }
        println("SCELTE ${scelte().map { it.scelta to it.frase }}")
        assertEquals(listOf("fratello", "zucchine"), scelte().filter { it.scelta == Gesto.ABBANDONATA }.map { it.frase })
        partito
        Thread.sleep(200)
        // Di corsa, senza aspettare i risultati fra una lettera e l'altra; poi si esce con due lettere.
        cambia("idraulicox")
        for (n in 9 downTo 2) barra.performTextReplacement("idraulicox".take(n))
        esciERientra()
        aspetta("la terza") { scelte().count { it.scelta == Gesto.ABBANDONATA } == 3 }
        assertEquals("idraulicox", scelte().last { it.scelta == Gesto.ABBANDONATA }.frase)
    }

    @Test
    fun `chiuso4 imparata una parola, la stessa col punto interrogativo va a Filo, senza resta accesa`() {
        accendi()
        scrivi("mamma")
        riga("Mamma").performClick()
        aspetta("imparata") { runBlocking { servizi.ricerca.leggi() }.any { v -> v.nome == "Mamma" && v.parole.any { it.testo == "mamma" } } }
        partito
        Thread.sleep(300)
        scrivi("mamma?")
        riga("Chiedi a Filo").assertIsSelected()
        barra.performImeAction()
        aspetta("chiesta") { scelte().any { it.scelta == Gesto.CHIESTA && it.frase == "mamma?" } }
        assertEquals(null, partito)
        scrivi("mamma")
        riga("Mamma").assertIsSelected()
    }

    @Test
    fun `chiuso5 un articolo incollato e Invio subito va a Filo intero e in fretta`() {
        accendi()
        val motore = TelefonoInventato.motore()
        val articolo = generateSequence { "quella riunione con Marco sul preventivo della stazione domani" }.take(1000).joinToString(" ")
        for (misura in listOf(300, 600, 999, 1001, articolo.length)) {
            val testo = articolo.take(misura)
            repeat(3) { motore.cerca(testo) }
            val inizio = System.nanoTime()
            motore.cerca(testo)
            println("MISURA $misura: ${"%.1f".format((System.nanoTime() - inizio) / 1e6)} ms")
        }
        barra.performTextReplacement(articolo)
        barra.performImeAction()
        aspetta("nel filo") { (servizi.filo as FiloFinto).let { f -> runBlocking { scelte().any { it.scelta == Gesto.CHIESTA && it.frase == articolo } } } }
        scrivi(articolo)
        riga("Chiedi a Filo").assertIsSelected()
        esciERientra()
        cambia("me")
        esciERientra()
        assertEquals(listOf(articolo, "me"), cercatore.righe.value.frasi.map { it.testo })
    }

    // ---- la stessa causa del primo, altre porte ----

    @Test
    fun `r1 un indirizzo incollato e lasciato a metà resta dopo un'altra ricerca`() {
        accendi()
        val link = "https://www.esempio.it/annunci/trilocale-via-mazzini-12?rif=88213"
        scrivi(link)
        esciERientra()
        barra.performClick()
        riga(link).assertIsDisplayed()
        scrivi("me")
        indietro()
        barra.performClick()
        assestati()
        riga(link).assertIsDisplayed()
    }

    @Test
    fun `r1 una frase ritrovata tornando da una persona non si perde uscendo di nuovo`() {
        accendi()
        scrivi(lunga)
        riga("Giulia Bruni").performClick()
        aspetta("aperta") { scelte().any { it.scelta == Gesto.APERTA } }
        esci()
        rientra()
        assertEquals(lunga, servizi.bozza.contenuto.value.testo)
        esciERientra()
        barra.performClick()
        assestati()
        println("FRASI DOPO ${cercatore.righe.value.frasi.map { it.testo }} BARRA «${servizi.bozza.contenuto.value.testo}»")
        riga(lunga).assertIsDisplayed()
    }

    @Test
    fun `r1 aperta una persona con una frase scritta e tornati col tasto casa, la frase si ritrova`() {
        accendi()
        scrivi(lunga)
        riga("Giulia Bruni").performClick()
        aspetta("aperta") { scelte().any { it.scelta == Gesto.APERTA } }
        esci()
        schermo.runOnUiThread { servizi.navigazione.allaBase() }
        rientra()
        barra.performClick()
        assestati()
        println("FRASI CASA ${cercatore.righe.value.frasi.map { it.testo }} BARRA «${servizi.bozza.contenuto.value.testo}»")
        riga(lunga).assertIsDisplayed()
    }

    @Test
    fun `stress frasi strane e tante`() {
        accendi()
        barra.performClick()
        val strane = listOf("<b>ciao</b> \"virgolette\" \\ e", "🙂 🙃 👩‍👩‍👧 e", "a\nb c", "null e", "[] {} e") + (1..20).map { "frase numero $it lasciata a" }
        for (f in strane) { scrivi(f); esciERientra(); assestati() }
        assertEquals(strane.reversed(), cercatore.righe.value.frasi.map { it.testo })
        assertEquals(strane.reversed(), FrasiAMeta(app).tutte.map { it.testo })
        scrivi("   ")
        esciERientra()
        assertEquals(strane.size, FrasiAMeta(app).tutte.size)
        schermo.runOnUiThread { cercatore.togliFrase(cercatore.righe.value.frasi.first()) }
        aspetta("tolta") { cercatore.righe.value.frasi.size == strane.size - 1 }
    }
}
