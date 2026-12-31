package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R6RifaiVecchio {
    @Test
    fun `r6 «Rifai» sulla riga di un compito già rifatto funziona ancora`() {
        val app = Contaminuti()
        val passi = listOf(compila("Minuti" to "25", poi = "Avvia"), finisce("", "Mancano 25 minuti"))
        val t = TelefonoConLeApp(app, battute = passi + passi + passi)
        t.chiede("25 minuti su Contaminuti", "app" to "Contaminuti")
        val prima = t.fine
        app.parte = null
        t.tocca("Rifai")
        assertEquals("25", app.parte)
        app.parte = null
        t.tocca("Rifai", prima)
        assertEquals("25", app.parte)
    }
}
