package red.filo.app.aree.impegni

import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso

/** Un impegno di cui si parla più di una volta: spostato, disdetto, riconfermato, ridetto altrove, rifiutato. */
@RunWith(AndroidJUnit4::class)
class RipensamentiTest : ConUnTelefono() {
    private val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()

    private fun evento(titolo: String, da: String, a: String, luogo: String) {
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to il(da), Instances.END to il(a), Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to 0)
    }

    private fun promemoriaAlle16(luogo: String = "") {
        messaggio("ci vediamo alle 16", letto("Bruni", "oggi", "16:00", luogo = luogo))
        tocca("Bruni alle 16:00 · Ricordamelo")
    }

    private fun sposta(ora: String) = messaggio("facciamo alle $ora", letto("", "", ora, tipo = "cambia", di = "a1"))
    private fun disdice() = messaggio("non posso più", letto("", "", "", tipo = "disdice", di = "a1"))
    private fun suona(ora: String) { t.ora = il("2026-12-28T$ora"); runBlocking { t.pezzi.agenda.suona() } }

    @Test
    fun `spostato e non ancora accettato - il promemoria suona dicendo l'ora nuova, e dopo si può ancora spostare`() {
        promemoriaAlle16()
        sposta("17:00")
        suona("15:30")
        assertEquals("Bruni passa alle 17:00", titolo())
        assertEquals(listOf("Bruni passa alle 17:00 · Sposta"), testi())
        assertTrue("Sposta" in t.righe.single().parole)
        t.tocca(t.righe.single(), "Sposta")
        suona("16:30")
        assertEquals("Bruni alle 17:00", titolo())
    }

    @Test
    fun `anticipato e non ancora accettato - suona in tempo per l'ora nuova`() {
        promemoriaAlle16()
        sposta("15:00")
        suona("14:29")
        assertEquals(0, suonata().size)
        suona("14:30")
        assertEquals("Bruni passa alle 15:00", titolo())
    }

    @Test
    fun `disdetto e non ancora tolto - il promemoria non suona come se l'impegno ci fosse`() {
        promemoriaAlle16()
        disdice()
        suona("15:30")
        assertEquals("Non si fa più: Bruni alle 16:00", titolo())
    }

    @Test
    fun `disdetto e poi riconfermato - il promemoria torna com'era`() {
        promemoriaAlle16()
        disdice()
        assertEquals(listOf("Non si fa più: Bruni alle 16:00 · Togli il promemoria"), testi())
        messaggio("anzi ci sono, alle 16 come d'accordo", letto("Bruni", "oggi", "16:00"))
        assertEquals(emptyList<String>(), testi())
        assertEquals("Ti ricordo Bruni alle 15:30, è alle 16:00", t.righe.single().testo)
    }

    @Test
    fun `lo stesso impegno da due conversazioni lo sposta anche la seconda`() {
        messaggio("gita giovedì 7:45", letto("Gita", "giovedì", "07:45"), chat = "Classe")
        messaggio("la gita è giovedì alle 7:45", letto("Gita", "giovedì", "07:45"), chat = "Ada")
        messaggio("la gita è alle 8", letto("", "", "08:00", tipo = "cambia", di = "a1"), chat = "Ada")
        assertEquals(listOf("Gita, giovedì 31 alle 8:00 · Ricordamelo"), testi())
    }

    @Test
    fun `di un promemoria chiesto a parole lo spostamento letto in un messaggio si propone`() {
        azione("metti_promemoria", "cosa" to "Ritiro Leo", "impegno" to "2026-12-28T16:30")
        messaggio("il ritiro di Leo è alle 16:30", letto("Ritiro Leo", "oggi", "16:30"), chat = "Maestra")
        assertEquals(emptyList<String>(), testi())
        messaggio("oggi si esce alle 15:30", letto("", "", "15:30", tipo = "cambia", di = "a1"), chat = "Maestra")
        assertEquals(listOf("Ritiro Leo passa alle 15:30 · Sposta"), testi())
    }

    @Test
    fun `due posti nella stessa città sono due impegni, anche fra messaggi e calendario`() {
        evento("Dentista", "2026-12-28T17:00", "2026-12-28T18:00", "Via Roma 3, 20121 Milano MI, Italia")
        messaggio("alle 18 in via Verdi 8, Milano", letto("Bruni", "oggi", "18:00", luogo = "via Verdi 8, Milano"))
        messaggio("visita oggi alle 18, via Po 3 Milano", letto("Visita", "oggi", "18:00", luogo = "via Po 3, Milano"), chat = "Studio")
        assertEquals(setOf("Bruni alle 18:00 · Ricordamelo", "Visita alle 18:00 · Ricordamelo"), testi().toSet())
        assertTrue(t.proposte().none { "nel calendario" in it.menu!!.spiegazione!! })
        t.ora = il("2026-12-28T16:10")
        assertEquals("Dentista, Via Roma 3, 20121 Milano MI, Italia · Portami", testi().first())
    }

    @Test
    fun `cambiato il posto, la strada porta a quello nuovo`() {
        promemoriaAlle16("via Verdi 8")
        messaggio("vieni in via Po 40 invece, stessa ora", letto("", "", "", tipo = "cambia", di = "a1", luogo = "via Po 40"))
        assertEquals("Ti ricordo Bruni alle 15:00, è alle 16:00, via Po 40", t.righe.single().testo)
        t.ora = il("2026-12-28T15:10")
        assertEquals(listOf("Bruni, via Po 40 · Portami"), testi())
    }

    @Test
    fun `spenta la strada, nell'ora prima resta la proposta del promemoria`() {
        runBlocking { t.pezzi.rifiuti.no(Rifiuti.STRADA, "x", 2) }
        messaggio("alle 16 in via Verdi 8", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8"))
        t.ora = il("2026-12-28T15:05")
        assertEquals(listOf("Bruni alle 16:00 · Ricordamelo"), testi())
    }

    @Test
    fun `disdetto in un messaggio, il calendario non ne propone la strada`() {
        evento("Bruni", "2026-12-28T16:00", "2026-12-28T17:00", "via Mazzini 12")
        messaggio("alle 16 da me", letto("Bruni", "oggi", "16:00"))
        disdice()
        t.ora = il("2026-12-28T15:10")
        assertEquals(emptyList<String>(), testi())
    }

    @Test
    fun `un'altra lettura già passata non si offre`() {
        messaggio("ci vediamo alle 4", letto("Bruni", "oggi", "16:00", certa = false, altre = "\"04:00\""))
        assertFalse("Alle 4:00" in t.righe.single().parole)
        assertFalse("Alle 4:00" in t.proposte().single().menu!!.voci.map { it.testo })
    }

    @Test
    fun `chiesto a parole su una proposta e annullato, la proposta torna`() {
        messaggio("il ritiro è alle 16:30", letto("Ritiro", "oggi", "16:30"))
        val fatta = azione("metti_promemoria", "cosa" to "Ritiro", "impegno" to "2026-12-28T16:30") as EsitoAzione.Fatta
        runBlocking { t.servizi.aree.azioni.first { it.nome == "metti_promemoria" }.annulla(fatta.ricevuta!!) }
        assertEquals(listOf("Ritiro alle 16:30 · Ricordamelo"), testi())
    }

    @Test
    fun `un sito non passa per un posto, un corso abbreviato sì`() {
        messaggio("ritiri il premio oggi alle 10:50", letto("Ritiro premio", "oggi", "10:50", luogo = "premi-poste.shop/ritira"), chat = "Premi")
        messaggio("alle 10:55 in c.so Italia 3", letto("Bruni", "oggi", "10:55", luogo = "c.so Italia 3"))
        assertEquals(listOf("Bruni, c.so Italia 3 · Portami"), testi().filter { "Portami" in it })
        assertTrue(testi().none { "premi-poste.shop" in it })
    }

    @Test
    fun `a filtro spento ciò che viene dai messaggi non va al modello`() {
        messaggio("visita alle 16 in via Verdi 8", letto("Visita", "oggi", "16:00", luogo = "via Verdi 8"), chat = "Studio")
        t.filtro.acceso = false
        assertTrue((azione("elenca_promemoria") as EsitoAzione.Fatta).soloQui)
    }

    @Test
    fun `il giorno in cui è scritto è oggi, e quello dopo una settimana si sceglie`() {
        t.ora = il("2026-12-31T09:00")
        messaggio("assemblea giovedì alle 18", letto("Assemblea", "giovedì", "18:00"))
        assertEquals(listOf("Assemblea, oggi alle 18:00 · Ricordamelo"), testi())
        t.tocca(t.righe.single(), "Giovedì 7 gennaio 2027")
        assertEquals(il("2027-01-07T18:00"), t.impegni().single().quando)
    }

    @Test
    fun `giovedì della settimana prossima non è questo`() {
        messaggio("giovedì della settimana prossima alle 18 assemblea", letto("Assemblea", "giovedì", "18:00", settimane = 1))
        messaggio("lunedì 4 alle 11 esame", letto("Esame", "4", "11:00"), chat = "Prof")
        assertEquals(setOf("Assemblea, giovedì 7 gennaio 2027 alle 18:00 · Ricordamelo", "Esame, lunedì 4 gennaio 2027 alle 11:00 · Ricordamelo"), testi().toSet())
    }

    @Test
    fun `cancellato da chi l'ha scritto, del messaggio non resta copia nemmeno dopo il suono`() {
        promemoriaAlle16()
        suona("15:30")
        assertTrue("ci vediamo alle 16" in t.righe.single().perche!!)
        runBlocking { t.servizi.archivio.notifiche().nascondi(t.impegni().single().let { r -> t.pezzi.agenda.messaggi(r).map { it.id } }, true) }
        t.proposte()
        assertNull(t.righe.single().perche)
    }
}
