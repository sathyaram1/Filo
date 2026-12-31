package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R12PinSuiTasti {
    @Test
    fun `r12 un PIN battuto sui tasti di una schermata che lo chiede non parte da solo`() {
        val app = Bacheca("Inserisci il PIN").apply { tasti = (0..9).map { "$it" } }
        val t = TelefonoConLeApp(app, battute = listOf(tocca("4"), tocca("7"), tocca("1"), tocca("9"), finisce("Fatto")), risponde = { false })
        t.chiede("entra in Bacheca col PIN 4719", "app" to "Bacheca")
        assertEquals("chieste: ${t.chieste.size}", emptyList<String>(), app.toccati)
    }
}
