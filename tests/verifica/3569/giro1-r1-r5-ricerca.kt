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
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.ServiziFinti

/**
 * Verifica #3569, giro 1: rosse finché i rilievi r1-r5 della critica restano. Gradle non legge questa cartella: per correrle
 * si copia il file in android/app/src/test/kotlin/red/filo/app/aree/ricerca/ col nome VerificaGiro1Test.kt e si lancia
 * `node scripts/android.mjs test --tests '*VerificaGiro1*'`; poi la copia si toglie.
 */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class VerificaGiro1Test {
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

    private fun esciERientra() {
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        schermo.waitForIdle()
    }

    private fun indietro() {
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
    }

    private val lunga = "scrivi alla signora Bruni che arrivo tardi perché il furgone non parte e"

    @Test
    fun `r1 la frase lasciata a metà si ritrova anche dopo aver iniziato e lasciato una ricerca`() {
        accendi()
        scrivi(lunga)
        esciERientra()
        barra.performClick()
        riga(lunga).assertIsDisplayed()
        scrivi("me")
        indietro()
        barra.performClick()
        schermo.waitForIdle()
        riga(lunga).assertIsDisplayed()
    }

    @Test
    fun `r2 tornando con la barra ancora attiva la frase a metà c'è`() {
        accendi()
        var mancate = 0
        for (n in 1..25) {
            if (n == 1) barra.performClick()
            scrivi("$lunga $n")
            esciERientra()
            aspetta("vuota") { cercatore.righe.value.contenuto.testo.isEmpty() }
            Thread.sleep(150); schermo.waitForIdle()
            val vista = cercatore.righe.value.frase?.testo
            if (vista != "$lunga $n") { mancate++; println("GIRO $n aperti=${cercatore.aperti.value} vista=«$vista» vera=«${FraseAMeta(app).contenuto?.testo}»") }
        }
        println("MANCATE $mancate su 25")
        assertEquals(0, mancate)
    }

    @Test
    fun `r3 una ricerca a vuoto cancellata lettera per lettera si registra intera`() {
        accendi()
        "fratello".indices.forEach { barra.performTextReplacement("fratello".take(it + 1)); assestati() }
        for (n in 7 downTo 0) { barra.performTextReplacement("fratello".take(n)); assestati() }
        aspetta("registrata") { scelte().any { it.scelta == Gesto.ABBANDONATA } }
        assertEquals(listOf("fratello"), scelte().filter { it.scelta == Gesto.ABBANDONATA }.map { it.frase })
    }

    @Test
    fun `r4 imparata una parola, la stessa col punto interrogativo va a Filo`() {
        accendi()
        scrivi("mamma")
        riga("Mamma").performClick()
        aspetta("imparata") { runBlocking { servizi.ricerca.leggi() }.any { v -> v.nome == "Mamma" && v.parole.any { it.testo == "mamma" } } }
        partito
        Thread.sleep(300)
        scrivi("mamma?")
        println("MAMMA?: accesa ${cercatore.righe.value.esito?.accesa?.voce?.nome}")
        riga("Chiedi a Filo").assertIsSelected()
    }

    @Test
    fun `r5 una lettera in più in un testo lungo incollato costa meno di un decimo di secondo`() {
        val motore = TelefonoInventato.motore()
        val testo = (1..5000).joinToString(" ") { listOf("quella", "riunione", "Marco", "preventivo", "stazione", "domani$it")[it % 6] }
        repeat(2) { motore.cerca(testo) }
        val inizio = System.nanoTime()
        motore.cerca(testo)
        val ms = (System.nanoTime() - inizio) / 1e6
        assertTrue("$ms ms", ms < 100)
    }
}
