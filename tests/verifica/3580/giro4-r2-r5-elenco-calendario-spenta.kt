package red.filo.app.aree.impegni

// Si lancia copiata in android/app/src/test/kotlin/red/filo/app/aree/impegni/Giro4Test.kt:
// npm run android:test -- --tests '*Giro4Test*'

import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

@RunWith(AndroidJUnit4::class)
class Giro4Test : ConUnTelefono() {
    @Test
    fun `r2 chi risponde sa che l'impegno è di oggi`() {
        messaggio("visita alle 16 in via Roma 3", letto("Visita", "oggi", "16:00", luogo = "via Roma 3"))
        assertTrue(azione("elenca_promemoria").frase.let { "oggi" in it || "28" in it })
    }

    @Test
    fun `r3 lo stesso evento in due calendari è una strada sola`() {
        val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        for (id in 1L..2L) {
            calendario.eventi += mapOf(
                Instances.EVENT_ID to id, Instances.TITLE to "Cena", Instances.BEGIN to il("2026-12-28T10:50"), Instances.END to il("2026-12-28T12:00"),
                Instances.EVENT_LOCATION to "Piazza Navona 3, Roma", Instances.ALL_DAY to 0,
            )
        }
        assertEquals(listOf("Cena, Piazza Navona 3, Roma · Portami"), testi())
    }

    @Test
    fun `r4 spente le proposte dai messaggi, quella in vista sparisce`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        assertEquals(listOf("Bruni alle 16:00 · Ricordamelo"), testi())
        t.servizi.impostazioni.scrivi(Impegni.MESSAGGI, false)
        assertEquals(emptyList<String>(), testi())
    }

    @Test
    fun `r5 il promemoria che ha già suonato è ancora un impegno del giorno`() {
        Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY)
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        t.ora = il("2026-12-28T15:30")
        runBlocking { t.pezzi.agenda.suona() }
        t.ora = il("2026-12-28T15:45")
        assertTrue("Bruni" in azione("leggi_calendario", "dal" to "2026-12-28").frase)
    }

    @Test
    fun `r5 un impegno spostato conta nel giorno nuovo`() {
        Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY)
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        messaggio("giovedì alle 9", letto("Bruni", "giovedì", "09:00"))
        tocca("Bruni, giovedì 31 alle 9:00 · Ricordamelo")
        messaggio("facciamo venerdì", letto("", "venerdì", "", tipo = "cambia", di = "a1"))
        assertTrue("Bruni" in azione("leggi_calendario", "dal" to "2027-01-01").frase)
    }
}
