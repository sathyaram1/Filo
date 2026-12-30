package red.filo.app.aree.impegni

import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Verifica #3580, giro 2: rosse finché il rilievo col loro numero non è corretto. Per lanciarle si copia fra le prove dell'area impegni, col nome Giro2Test.kt. */
@RunWith(AndroidJUnit4::class)
class Giro2Test : ConUnTelefono() {
    private val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()

    private fun evento(titolo: String, da: String, a: String, luogo: String? = null) {
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to il(da), Instances.END to il(a), Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to 0)
    }

    private fun disdettoETolto() {
        messaggio("alle 16 in via Verdi 8", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        messaggio("non posso più", letto("", "", "", tipo = "disdice", di = "a1"))
        tocca("Non si fa più: Bruni alle 16:00 · Togli il promemoria")
    }

    // I nomi sono quelli che il modello vero ha dato a questi messaggi.

    @Test
    fun `r1 la stessa riunione da due chat è una proposta sola`() {
        messaggio("Riunione oggi alle 15, non mancate", letto("Riunione", "oggi", "15:00"), chat = "Ada")
        messaggio("ti ricordo la riunione delle 15", letto("Riunione", "oggi", "15:00"), chat = "Capo")
        assertEquals(listOf("Riunione alle 15:00 · Ricordamelo"), testi())
    }

    @Test
    fun `r1 la riunione del messaggio e quella del calendario sono una`() {
        evento("Riunione", "2026-12-28T15:00", "2026-12-28T16:00", "via Mazzini 12")
        messaggio("riunione alle 15", letto("Riunione", "oggi", "15:00"), chat = "Ada")
        t.ora = il("2026-12-28T14:10")
        assertEquals(listOf("Riunione, via Mazzini 12 · Portami"), testi())
    }

    @Test
    fun `r1 due cene alla stessa ora restano due, ognuna col suo posto`() {
        messaggio("cena da me stasera alle 20", letto("Cena da Ada", "oggi", "20:00"), chat = "Ada")
        messaggio("cena aziendale stasera alle 20 da Gino, ci sei?", letto("Cena aziendale da Gino", "oggi", "20:00", luogo = "Gino"), chat = "Capo")
        assertEquals(setOf("Cena da Ada alle 20:00 · Ricordamelo", "Cena aziendale da Gino alle 20:00 · Ricordamelo"), testi().toSet())
        assertEquals(null, t.impegni().first { it.cosa == "Cena da Ada" }.luogo)
    }

    @Test
    fun `r1 prendere Leo a scuola non porta dal suo dentista`() {
        evento("Dentista Leo", "2026-12-28T18:00", "2026-12-28T19:00", "via Roma 44")
        messaggio("vieni tu a prendere Leo alle 16:30?", letto("Prendere Leo", "oggi", "16:30"), chat = "Marta")
        t.ora = il("2026-12-28T15:40")
        assertEquals(listOf("Prendere Leo alle 16:30 · Ricordamelo"), testi())
        t.ora = il("2026-12-28T17:10")
        assertEquals(listOf("Dentista Leo, via Roma 44 · Portami"), testi())
    }

    @Test
    fun `r3 disdetto e tolto, la strada non si propone`() {
        disdettoETolto()
        t.ora = il("2026-12-28T15:10")
        assertEquals(emptyList<String>(), testi())
    }

    @Test
    fun `r3 disdetto e tolto, l'ora nuova si propone`() {
        disdettoETolto()
        messaggio("facciamo domani alle 10?", letto("Bruni", "domani", "10:00", tipo = "cambia", di = "a1"))
        assertEquals(listOf("Bruni, martedì 29 alle 10:00 · Ricordamelo"), testi())
    }

    @Test
    fun `r3 disdetto e tolto e poi riconfermato, si ripropone`() {
        disdettoETolto()
        messaggio("anzi ci sono, alle 16", letto("Bruni", "oggi", "16:00", tipo = "cambia", di = "a1"))
        assertEquals(listOf("Bruni alle 16:00 · Ricordamelo"), testi())
    }

    @Test
    fun `r4 stasera a mezzanotte e mezza è la notte che arriva`() {
        t.ora = il("2026-12-28T21:00")
        messaggio("festa da me stasera a mezzanotte e mezza", letto("Festa", "oggi", "00:30"))
        assertEquals(listOf(il("2026-12-29T00:30")), t.impegni().map { it.quando })
    }

    @Test
    fun `r5 domani scritto dopo mezzanotte offre anche il giorno che comincia`() {
        t.ora = il("2026-12-28T00:30")
        messaggio("ci vediamo domani alle 10", letto("Bruni", "domani", "10:00"))
        assertEquals(listOf("Bruni, martedì 29 alle 10:00 · Ricordamelo"), testi())
        assertTrue(t.righe.single().parole.toString(), t.righe.single().parole.any { "28" in it })
    }

    @Test
    fun `r6 l'ora diversa nel calendario si legge nella proposta`() {
        evento("Incontro Bruni", "2026-12-28T16:00", "2026-12-28T17:00", "via Verdi 8")
        messaggio("ci vediamo alle 18", letto("Bruni", "oggi", "18:00"))
        assertTrue(testi().toString(), testi().any { "nel calendario: 16:00" in it })
    }

    @Test
    fun `r7 nella proposta non compare un indirizzo di Internet scritto nel messaggio`() {
        messaggio("x", letto("Conto", "oggi", "15:00", certa = false, parole = "su www.banca-finta.example"), chat = "Banca")
        messaggio("y", letto("Call", "oggi", "15:00", zona = "Europe/Lisbon", citta = "http://finta.example"), chat = "Altra")
        assertTrue(testi().toString(), testi().none { "finta" in it })
    }
}
