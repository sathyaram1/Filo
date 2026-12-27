package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello

@RunWith(AndroidJUnit4::class)
@Config(application = ConCondividere::class, qualifiers = "w411dp-h891dp-mdpi")
class Giro3FrasiTest {
    @get:Rule
    val schermo = createEmptyComposeRule()

    private val limiti = LimitiDelModello()
    private fun pdf(nome: String, pagine: Int, byte: Long) = conLePagine(Allegato.File("file:///$nome", nome, PDF, byte, pagine), limiti)

    @Test
    fun `r3 un PDF troppo pesante da solo dice quanto, e non dà la colpa ad altro`() {
        val frase = note(listOf(pdf("mappa.pdf", 1, 120_000_000)), limiti).values.single()!!.frase
        assertFalse("nella barra c'è solo lui, e Filo dice «$frase»", "resto" in frase)
        assertTrue("non dice quanto: «$frase»", frase.any { it.isDigit() })
    }

    @Test
    fun `r3 due PDF che insieme sono troppi dicono quanto ne prende`() {
        val frase = note(listOf(pdf("a.pdf", 150, 1_000_000), pdf("b.pdf", 150, 1_000_000)), limiti).values.last()!!.frase
        assertTrue("non dice quanto: «$frase»", frase.any { it.isDigit() })
    }

    @Test
    fun `r3 una nota vuota non dà la colpa all'altra app`() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        ActivityScenario.launch<AttivitaCondividi>(Intent(app, AttivitaCondividi::class.java).setAction(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, " ")).use {
            schermo.waitForIdle()
            val frasi = (app as FiloApp).servizi.bozza.stati.value.values.map { it.frase }
            assertFalse("$frasi", frasi.any { "L'altra app non me lo lascia" in it })
        }
    }
}
