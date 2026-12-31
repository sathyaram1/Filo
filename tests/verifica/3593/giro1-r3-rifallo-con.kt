package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Bozza

/** Si lancia copiato in `android/app/src/test/kotlin/red/filo/app/aree/usaleapp/`. */
@RunWith(AndroidJUnit4::class)
class Giro1R3RifalloCon {
    @Test
    fun `r3 rifallo con un altro nome, le proposte si distinguono e i nomi di prima non restano nel compito`() {
        val app = Chiacchiera(mutableMapOf("Anna Verdi" to "ciao", "Marco Neri" to "ciao", "Zeno Blu" to "ciao"))
        fun passi(a: String) = listOf(tocca(a), compila("Messaggio" to "arrivo", poi = "Invia"), finisce("", "arrivo"))
        val t = TelefonoConLeApp(app, battute = passi("Anna Verdi") + listOf(fa(INDIETRO)) + passi("Marco Neri") + listOf(fa(INDIETRO)) + passi("Zeno Blu"))
        t.chiede("scrivi ad Anna Verdi su Chiacchiera: arrivo", "app" to "Chiacchiera", "compito" to "Scrivo ad Anna Verdi «arrivo»")
        t.chiede("rifallo con Marco Neri", "compito" to "a Marco Neri", fare = "rifai")
        t.chiede("rifallo con Zeno Blu", "compito" to "a Zeno Blu", fare = "rifai")
        assertEquals(listOf("Anna Verdi: arrivo", "Marco Neri: arrivo", "Zeno Blu: arrivo"), app.mandati)
        val proposte = DaRifare(t.servizi) { t.compiti }.mosse(Bozza.Contenuto("scrivi")).map { it.riga.testo }
        assertEquals("$proposte", proposte.size, proposte.toSet().size)
        assertFalse("Marco Neri" in t.compiti.ricordati.tutti().last().compito)
    }
}
