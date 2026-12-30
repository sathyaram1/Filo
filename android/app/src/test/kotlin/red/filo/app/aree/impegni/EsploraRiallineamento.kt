package red.filo.app.aree.impegni

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import red.filo.app.FiloApp
import red.filo.app.comune.PER_IL_PLAY_STORE
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.dichiarazione

/** Verifica #3580, riallineamento. */
@RunWith(AndroidJUnit4::class)
class EsploraRiallineamento : ConUnTelefono() {
    @Test
    fun `r1 prima di leggere il calendario Filo dice cosa legge e dove va`() =
        assertNotNull("il calendario si chiede senza dichiararlo", Permesso.CALENDARIO.dichiarazione)

    @Test
    fun `il calendario c'è solo dove si può chiedere, e i promemoria ovunque`() {
        val azioni = Impegni.azioni((app as FiloApp).servizi)
        val nomi = azioni.map { it.nome }
        assertTrue(nomi.toString(), nomi.containsAll(listOf("metti_promemoria", "cambia_promemoria")))
        assertEquals(!PER_IL_PLAY_STORE, "leggi_calendario" in nomi)
        assertEquals("ESPLORA chi manda a leggi_calendario, play=$PER_IL_PLAY_STORE", emptyList<String>(), azioni.filter { "leggi_calendario" in it.descrizione }.map { it.nome })
    }

    @Test
    @Config(sdk = [34])
    fun `senza le sveglie al minuto il promemoria si mette lo stesso e lo dice`() {
        ShadowAlarmManager.setCanScheduleExactAlarms(false)
        messaggio("alle 16 in via Verdi 8", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        println("ESPLORA inesatte: ${t.righe.map { it.testo }} ${t.impegni().map { it.suona }} ${LocalDateTime.now()}")
        assertTrue(t.righe.any { "Può tardare di qualche minuto" in it.testo })
    }

    @Test
    fun `due no dalla riga vera spengono, e la spesa degli impegni non è una domanda`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        assertEquals(listOf("Bruni alle 16:00 · Ricordamelo"), testi())
    }
}
