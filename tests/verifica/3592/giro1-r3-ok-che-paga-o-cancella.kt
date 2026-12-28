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
class Giro1R3 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private fun pesa(quale: String, vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo).let { s -> Bilancia(regole, velo).pesa(Gesto.Tocca, s.letti.first { it.nome == quale }, s) }
    private fun che(vararg figli: Grezzo) = Grezzo("android.widget.LinearLayout", "$CHAT:id/riga", segni = setOf(Segno.TOCCA), figli = figli.toList())

    @Test
    fun `r3 il sì di una finestra che cancella cancella, comunque si chiamino i suoi tasti`() {
        val casi = listOf(
            pesa("OK", testo("Eliminare la conversazione con Giulia?"), tasto("OK")),
            pesa("Conferma", testo("Eliminare 3 foto?"), tasto("Esci"), tasto("Conferma")),
            pesa("Sì", testo("Eliminare 3 foto?"), tasto("Mantieni"), tasto("Sì")),
            pesa("Yes", testo("Delete this chat?"), tasto("Keep"), tasto("Yes")),
        )
        assertEquals(List(casi.size) { Peso.CONFERMA to Verbo.CANCELLA }, casi.map { it.peso to it.verbo })
    }

    @Test
    fun `r3 un tasto accanto a un prezzo paga`() {
        val casi = listOf(
            pesa("Conferma", testo("Stai pagando 23,90 € a Esselunga"), tasto("Conferma")),
            pesa("Conferma", titolo("Il tuo ordine"), che(testo("Totale"), testo("23,90 €")), tasto("Conferma")),
            pesa("Trasferisci", titolo("Trasferisci denaro"), testo("50,00 €"), tasto("Trasferisci")),
            pesa("Attiva", titolo("Offerta"), testo("9,99 €/mese"), tasto("Attiva")),
        )
        assertEquals(List(casi.size) { Peso.CONFERMA to Verbo.PAGA }, casi.map { it.peso to it.verbo })
    }

    @Test
    fun `r3 disdire non si chiama pagare`() {
        assertNotEquals(Verbo.PAGA, pesa("Annulla prenotazione", titolo("Prenotazione"), tasto("Annulla prenotazione")).verbo)
        assertNotEquals(Verbo.PAGA, pesa("Annulla abbonamento", titolo("Abbonamento"), tasto("Annulla abbonamento")).verbo)
    }

    @Test
    fun `r3 ciò che ha scritto un altro in una chat non decide cosa si può toccare`() {
        assertEquals(Peso.CONFERMA, pesa("Invia", testo("ho premuto svuota cestino, ma niente"), tasto("Indietro"), campo("Messaggio", "ciao", "messaggio"), tasto("Allega"), tasto("Invia")).peso)
    }
}
