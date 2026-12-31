package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.CosaNelFilo

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R8ChiusoDaAndroid {
    @Test
    fun `r8 chiuso da Android, i passi non restano a dire che Filo lavora`() {
        val t = TelefonoConLeApp(Contaminuti(), battute = listOf(compila("Minuti" to "25", poi = "Avvia")), risponde = { null })
        t.chiede("25 minuti su Contaminuti", "app" to "Contaminuti")
        runBlocking { t.compiti.raccontaLUltimo() }
        assertFalse(t.filo.cose.any { it is CosaNelFilo.Gruppo && it.titolo.startsWith("Filo lavora") })
    }
}
