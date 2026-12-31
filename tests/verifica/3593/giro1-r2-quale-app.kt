package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.EsitoAzione

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. Basta che la risposta nomini l'app giusta. */
@RunWith(AndroidJUnit4::class)
class Giro1R2QualeApp {
    @Test
    fun `r2 l'app detta per ciò che fa parte, o la risposta dice quali app ci sono`() {
        val t = TelefonoConLeApp(Contaminuti(), battute = listOf(compila("Minuti" to "40", poi = "Avvia"), finisce("", "Mancano 40 minuti")))
        val e = t.chiede("metti il timer della lavatrice nell'app: 40 minuti", "app" to "app della lavatrice")
        assertTrue("$e", e is EsitoAzione.Fatta || "Contaminuti" in "$e")
    }

    @Test
    fun `r2 l'app col nome scritto attaccato si trova`() {
        val t = TelefonoConLeApp(Treni(), battute = listOf(compila("Arrivo" to "Bologna", poi = "Cerca"), finisce("ok")))
        val e = t.chiede("treni per Bologna su trenifacili", "app" to "trenifacili")
        assertTrue("$e", e is EsitoAzione.Fatta || "Treni Facili" in "$e")
    }
}
