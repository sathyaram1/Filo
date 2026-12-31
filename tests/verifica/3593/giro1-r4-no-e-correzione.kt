package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R4NoECorrezione {
    @Test
    fun `r4 dopo un no corretto toccando una scelta, il sì si richiede e il messaggio giusto parte`() {
        val app = Chiacchiera()
        lateinit var t: TelefonoConLeApp
        t = TelefonoConLeApp(
            app,
            battute = listOf(
                tocca("Anna Verdi"), compila("Messaggio" to "faccio tardi"), tocca("Invia"),
                fa(CHIEDI, "domanda" to "Cosa cambio?", "scelte" to "Scrivi che arrivo alle 5|Lascia stare"),
                compila("Messaggio" to "arrivo alle 5"), tocca("Invia"), finisce("", "arrivo alle 5"),
            ),
            risponde = { t.conferme.size > 1 },
        )
        t.chiede("scrivi ad Anna Verdi su Chiacchiera che faccio tardi", "app" to "Chiacchiera")
        t.toccaSotto("Scrivi che arrivo alle 5")
        assertEquals(listOf("Anna Verdi: arrivo alle 5"), app.mandati)
    }
}
