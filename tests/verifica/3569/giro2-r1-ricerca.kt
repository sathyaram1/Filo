package red.filo.app.aree.ricerca

import android.app.Application
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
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
 * Verifica #3569, giro 2: rosse finché il rilievo r1 resta. Gradle non legge questa cartella: per correrle si copia il file in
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
    private fun scelte() = runBlocking { servizi.archivio.scelte().di(Dove.RICERCA).first() }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 20_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun accendi() {
        telefono.installa("WhatsApp", "com.whatsapp")
        telefono.rubrica.aggiungi("bruni", "Giulia Bruni", Rubrica.NUMERO to "+39 333 1112223", PROFILO_WHATSAPP to "x")
        servizi.permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza) { servizi.aree.schermate.first { it.nome == servizi.navigazione.pila.value.last().schermata }.contenuto(null) }
            }
        }
        aspetta("le fonti") { cercatore.cheSiChiama("WhatsApp") != null && cercatore.cheSiChiama("Giulia Bruni") != null }
    }

    private fun assestati() {
        aspetta("i risultati") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun scrivi(testo: String) { barra.performTextInput(testo); assestati() }
    private fun esci() = schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED).let {}
    private fun rientra() { schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED); schermo.waitForIdle() }
    private fun toccaLaBarra() { barra.performClick(); assestati() }

    private fun apriGiuliaDallaFrase() {
        scrivi(lunga)
        riga("Giulia Bruni").performClick()
        aspetta("aperta") { scelte().any { it.scelta == Gesto.APERTA } }
        esci()
    }

    private val lunga = "scrivi alla signora Bruni che arrivo tardi perché il furgone non parte e"

    @Test
    fun `r1 una frase ritrovata tornando da una persona non si perde uscendo di nuovo`() {
        accendi()
        apriGiuliaDallaFrase()
        rientra()
        assertEquals(lunga, servizi.bozza.contenuto.value.testo)
        esci()
        rientra()
        toccaLaBarra()
        riga(lunga).assertIsDisplayed()
    }

    @Test
    fun `r1 aperta una persona dalla frase e tornati col tasto casa o a schermo spento, la frase si ritrova`() {
        accendi()
        apriGiuliaDallaFrase()
        schermo.runOnUiThread { servizi.navigazione.allaBase() }
        rientra()
        toccaLaBarra()
        riga(lunga).assertIsDisplayed()
    }

    @Test
    fun `r1 un indirizzo incollato e lasciato a metà resta dopo un'altra ricerca`() {
        accendi()
        val link = "https://www.esempio.it/annunci/trilocale-via-mazzini-12?rif=88213"
        scrivi(link)
        esci()
        rientra()
        toccaLaBarra()
        riga(link).assertIsDisplayed()
        scrivi("me")
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        schermo.waitForIdle()
        toccaLaBarra()
        riga(link).assertIsDisplayed()
    }
}
