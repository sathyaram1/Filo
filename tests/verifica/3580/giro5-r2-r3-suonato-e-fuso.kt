package red.filo.app.aree.impegni

// Si lancia copiata in android/app/src/test/kotlin/red/filo/app/aree/impegni/Giro5Test.kt:
// npm run android:test -- :app:testDebugUnitTest --tests '*Giro5Test*'

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class Giro5Test : ConUnTelefono() {
    /** Bruni domani alle 9, avvisato stasera alle 20. */
    private fun avvisatoLaSeraPrima() {
        messaggio("domani alle 9 in via Roma 3", letto("Bruni", "domani", "09:00", luogo = "via Roma 3"))
        tocca("Bruni, martedì 29 alle 9:00 · Ricordamelo")
        runBlocking { t.pezzi.mosse.laSeraPrima(t.impegni().single().chiave) }
        t.ora = il("2026-12-28T20:00")
        runBlocking { t.pezzi.agenda.suona() }
        assertEquals("Bruni, martedì 29 alle 9:00", titolo())
    }

    @Test
    fun `r2 un promemoria già suonato per un impegno di domani è ancora nell'elenco`() {
        avvisatoLaSeraPrima()
        assertTrue(azione("elenca_promemoria").frase, "Bruni" in azione("elenca_promemoria").frase)
    }

    @Test
    fun `r2 un promemoria già suonato per un impegno di domani si sposta a parole`() {
        avvisatoLaSeraPrima()
        val esito = azione("cambia_promemoria", "quale" to "Bruni", "impegno" to "2026-12-29T10:00")
        assertTrue(esito.frase, "10:00" in esito.frase)
        assertEquals(il("2026-12-29T10:00"), t.impegni().single().quando)
    }

    @Test
    fun `r3 spostata senza ridire il fuso, l'ora resta quella di Lisbona`() {
        messaggio("call alle 15 ora di Lisbona", letto("Call", "oggi", "15:00", zona = "Europe/Lisbon", citta = "Lisbona"), chat = "Ines")
        messaggio("facciamo alle 16", letto("Call", "", "16:00", tipo = "cambia", di = "a1"), chat = "Ines")
        assertEquals(listOf("Call alle 16:00 a Lisbona, 17:00 qui · Ricordamelo"), testi())
    }
}
