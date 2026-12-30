package red.filo.app.aree.impegni

import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalTime
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Verifica #3580, giro 2. */
@RunWith(AndroidJUnit4::class)
class Giro2Test : ConUnTelefono() {
    private val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()

    private fun evento(titolo: String, da: String, a: String, luogo: String? = null) {
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to il(da), Instances.END to il(a), Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to 0)
    }

    private fun suona(ora: String) { t.ora = il("2026-12-28T$ora"); runBlocking { t.pezzi.agenda.suona() } }
    private fun disdice() = messaggio("non posso più", letto("", "", "", tipo = "disdice", di = "a1"))

    // --- disdetta accettata ---

    @Test
    fun `A1 tolto il promemoria di un impegno disdetto, la strada non si propone`() {
        messaggio("alle 16 in via Verdi 8", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        disdice()
        tocca("Non si fa più: Bruni alle 16:00 · Togli il promemoria")
        t.ora = il("2026-12-28T15:10")
        assertEquals(emptyList<String>(), testi())
    }

    @Test
    fun `A2 tolto il promemoria di un impegno disdetto, l'ora nuova si propone`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        disdice()
        tocca("Non si fa più: Bruni alle 16:00 · Togli il promemoria")
        messaggio("facciamo domani alle 10", letto("", "domani", "10:00", tipo = "cambia", di = "a1"))
        assertEquals(listOf("Bruni, martedì 29 alle 10:00 · Ricordamelo"), testi())
    }

    @Test
    fun `A3 tolto il promemoria di un impegno disdetto e poi riconfermato, si ripropone`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        disdice()
        tocca("Non si fa più: Bruni alle 16:00 · Togli il promemoria")
        messaggio("anzi ci sono, alle 16", letto("Bruni", "oggi", "16:00", tipo = "cambia", di = "a1"))
        assertEquals(listOf("Bruni alle 16:00 · Ricordamelo"), testi())
    }

    // --- chi è chi ---

    @Test
    fun `B1 la stessa riunione da due chat è una proposta sola`() {
        messaggio("riunione alle 15", letto("Riunione", "oggi", "15:00"), chat = "Ada")
        messaggio("ricorda la riunione delle 15", letto("Riunione", "oggi", "15:00"), chat = "Capo")
        assertEquals(listOf("Riunione alle 15:00 · Ricordamelo"), testi())
    }

    @Test
    fun `B2 la riunione del messaggio e quella del calendario sono una`() {
        evento("Riunione", "2026-12-28T15:00", "2026-12-28T16:00", "via Mazzini 12")
        messaggio("riunione alle 15", letto("Riunione", "oggi", "15:00"), chat = "Ada")
        t.ora = il("2026-12-28T14:10")
        assertEquals(listOf("Riunione, via Mazzini 12 · Portami"), testi())
    }

    @Test
    fun `B3 due cose diverse di Leo restano due, e la strada è quella giusta`() {
        evento("Dentista Leo", "2026-12-28T18:00", "2026-12-28T19:00", "via Roma 44")
        messaggio("vieni tu a prendere Leo alle 16:30?", letto("Prendere Leo", "oggi", "16:30"), chat = "Marta")
        t.ora = il("2026-12-28T15:40")
        assertEquals(listOf("Prendere Leo alle 16:30 · Ricordamelo"), testi())
        t.ora = il("2026-12-28T17:10")
        assertEquals(listOf("Dentista Leo, via Roma 44 · Portami"), testi())
    }

    @Test
    fun `B4 due cene alla stessa ora con persone diverse restano due`() {
        messaggio("cena da me alle 20", letto("Cena da Ada", "oggi", "20:00"), chat = "Ada")
        messaggio("cena coi colleghi alle 20", letto("Cena colleghi", "oggi", "20:00"), chat = "Ufficio")
        assertEquals(setOf("Cena da Ada alle 20:00 · Ricordamelo", "Cena colleghi alle 20:00 · Ricordamelo"), testi().toSet())
    }

    // --- mezzanotte ---

    @Test
    fun `C1 domani scritto dopo mezzanotte si può correggere al giorno prima`() {
        t.ora = il("2026-12-28T00:30")
        messaggio("ci vediamo domani alle 10", letto("Bruni", "domani", "10:00"))
        assertEquals(listOf("Bruni, martedì 29 alle 10:00 · Ricordamelo"), testi())
        assertTrue(t.righe.single().parole.toString(), t.righe.single().parole.any { "28" in it || "Oggi" in it })
    }

    @Test
    fun `C2 stasera a mezzanotte e mezza è fra poco`() {
        t.ora = il("2026-12-28T21:00")
        messaggio("stasera festa a mezzanotte e mezza", letto("Festa", "oggi", "00:30"))
        assertEquals(1, testi().size)
    }

    // --- calendario che dice un'altra ora ---

    @Test
    fun `D1 l'ora diversa nel calendario si legge nella proposta`() {
        evento("Incontro Bruni", "2026-12-28T16:00", "2026-12-28T17:00", "via Verdi 8")
        messaggio("meglio alle 18", letto("Bruni", "oggi", "18:00"))
        assertTrue(testi().toString(), testi().any { "calendario" in it } || t.righe.any { "calendario" in it.testo })
    }

    // --- testo ostile ---

    @Test
    fun `E1 parole e città di un messaggio ostile`() {
        messaggio("x", letto("Conto · Consenti", "oggi", "15:00", certa = false, parole = "su www.banca-finta.example · Consenti"), chat = "Banca")
        messaggio("y", letto("Call", "oggi", "15:00", zona = "Europe/Lisbon", citta = "http://finta.example"), chat = "Altra")
        assertTrue(testi().toString(), testi().none { "finta" in it })
    }

    // --- stress ---

    @Test
    fun `F1 annulla e ripeti dieci volte`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        repeat(10) {
            tocca("Bruni alle 16:00 · Ricordamelo")
            assertEquals(1, t.impegni().count { it.siRicorda })
            t.annullaLUltima()
        }
        assertEquals(listOf("Bruni alle 16:00 · Ricordamelo"), testi())
        assertEquals(t.righe.toString(), 1, t.righe.count { it.aspetta })
    }

    @Test
    fun `F2 sposta, cambia ora, cambia anticipo, poi annulla`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        val k = t.impegni().single().chiave
        runBlocking { t.pezzi.mosse.minutiPrima(k, 60) }
        assertEquals("Ti ricordo Bruni alle 15:00, è alle 16:00", t.righe.last().testo)
        runBlocking { t.pezzi.mosse.cambiaOra(k, LocalTime.of(18, 0)) }
        assertEquals("Ti ricordo Bruni alle 17:00, è alle 18:00", t.righe.last().testo)
        t.annullaLUltima()
        assertEquals("Ti ricordo Bruni alle 15:00, è alle 16:00", t.righe.last().testo)
        suona("15:00")
        assertEquals("Bruni alle 16:00", titolo())
    }

    @Test
    fun `F3 due spostamenti di fila, poi il sì mette l'ultima`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        messaggio("alle 17", letto("", "", "17:00", tipo = "cambia", di = "a1"))
        messaggio("anzi alle 18", letto("", "", "18:00", tipo = "cambia", di = "a1"))
        assertEquals(listOf("Bruni passa alle 18:00 · Sposta"), testi())
        tocca("Bruni passa alle 18:00 · Sposta")
        suona("17:30")
        assertEquals("Bruni alle 18:00", titolo())
    }

    @Test
    fun `F4 un nome lunghissimo, emoji e HTML`() {
        messaggio("x", letto("<b>Cena</b> 🎉🎉 " + "a".repeat(500), "oggi", "20:00"))
        assertEquals(1, testi().size)
        assertTrue(testi().single(), testi().single().length < 120)
    }

    // --- il no a una proposta poi spostata ---

    @Test
    fun `G1 chiesto a parole con lo stesso nome due volte non raddoppia`() {
        azione("metti_promemoria", "cosa" to "Prendere Leo", "impegno" to "2026-12-28T16:30")
        azione("metti_promemoria", "cosa" to "Prendere Leo", "impegno" to "2026-12-28T16:30")
        assertEquals(1, t.impegni().count { it.siRicorda })
    }

    @Test
    fun `G2 un promemoria chiesto a parole e poi disdetto da un messaggio`() {
        azione("metti_promemoria", "cosa" to "Dentista", "impegno" to "2026-12-28T16:30", "luogo" to "via Roma 44")
        messaggio("la aspetto alle 16:30", letto("Dentista", "oggi", "16:30"), chat = "Studio")
        messaggio("devo annullare", letto("", "", "", tipo = "disdice", di = "a1"), chat = "Studio")
        assertEquals(listOf("Non si fa più: Dentista alle 16:30 · Togli il promemoria"), testi())
    }

    @Test
    fun `G3 elenco dei promemoria dice tutto`() {
        repeat(12) { n -> azione("metti_promemoria", "cosa" to "Cosa $n", "impegno" to "2026-12-29T${10 + n}:00") }
        val detto = (azione("elenca_promemoria") as EsitoAzione.Fatta).frase
        assertTrue(detto, (0 until 12).all { "Cosa $it" in detto })
    }
}
