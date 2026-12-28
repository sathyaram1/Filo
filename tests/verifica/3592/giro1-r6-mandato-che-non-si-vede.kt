package red.filo.app.aree.mani

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R6 {
    @Test
    fun `r6 un messaggio corto non risulta arrivato perché le sue lettere stavano già in un altro`() = scena(chat(scritto = "ok", ultimo = "guarda su Facebook")) {
        telefono.alFare = { telefono.schermata = chat(scritto = null, ultimo = "guarda su Facebook") }
        val fine = compito { tocca(elemento("Invia")) }
        rispondi(true)
        assertEquals("Premuto, non so se è arrivato", fine()!!.perche)
    }
}
