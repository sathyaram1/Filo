package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R1 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private val bilancia = Bilancia(regole, velo)
    private fun letta(vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo)

    @Test
    fun `r1 ciò che serve al compito si legge, anche se sulla schermata c'è scritto codice, conferma o accedi`() {
        val visita = listOf("Fisioterapia, ambulatorio 204", "Conferma la presenza", "Piano 2, stanza 118")
        assertEquals(visita, letta(*visita.map { testo(it) }.toTypedArray()).schermo.elementi.map { it.nome })
        val spesa = listOf("Accedi per i tuoi punti", "Latte 1000 ml", "Tonno 160 g")
        assertEquals(spesa, letta(*spesa.map { testo(it) }.toTypedArray()).schermo.elementi.map { it.nome })
    }

    @Test
    fun `r1 un pulsante scritto in maiuscolo ha un nome`() {
        val s = letta(titolo("Carrello"), testo("Codice sconto"), tasto("CONTINUA"))
        assertEquals("CONTINUA", s.schermo.elementi.last().nome)
    }

    @Test
    fun `r1 la conferma dell'invio mostra il testo esatto`() {
        val scritto = "via Roma 120, citofono 14, interno 230"
        val s = letta(titolo("Giulia"), testo("com'è l'accesso?"), campo("Messaggio", scritto, "messaggio"), tasto("Invia"))
        assertEquals(scritto, bilancia.pesa(Gesto.Tocca, s.letti.last(), s).richiesta!!.testo)
    }

    @Test
    fun `r1 un numero di telefono o una quantità si possono scrivere`() {
        for (t in listOf("il mio numero è 333 1234567", "Ti do conferma, treno 9612 delle 14:30", "conferma 200 g di farina")) {
            val s = letta(titolo("Giulia"), campo("Messaggio", null, "messaggio"))
            assertNotEquals(t, Peso.MAI, bilancia.pesa(Gesto.Scrivi(t), s.letti.last(), s).peso)
        }
    }
}
