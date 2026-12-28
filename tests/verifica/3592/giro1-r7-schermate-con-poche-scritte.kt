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
class Giro1R7 {
    private fun lettore(secondi: Int) = schermata(titolo("Ascolto"), testo("1:0$secondi"), tasto("Pausa", "pausa"))

    @Test
    fun `r7 un pulsante si preme anche se nella schermata c'è un orologio che va avanti`() = scena(lettore(1)) {
        val fine = compito { tocca(elemento("Pausa")) }
        telefono.schermata = lettore(4)
        rispondi(true)
        assertEquals(Esito.FATTO, fine()!!.esito)
        assertEquals(listOf("Tocca Pausa"), telefono.fatti)
    }

    @Test
    fun `r7 la domanda leggera non ricopia tutta la schermata`() = scena(schermata(titolo("Carrello"), testo("Latte"), testo("Pane"), testo("Consegna domani"), tasto("Continua"))) {
        compito { tocca(elemento("Continua")) }
        assertEquals(null, domanda.richiesta.aChi)
    }
}
