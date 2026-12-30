package red.filo.app.comune.contratti

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.FiloNellArchivio
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

/** Le stesse prove per il filo vero e per quello finto: se divergono, chi prova col finto si sbaglia. */
abstract class FiloTest {
    protected val luce = AzioneFinta()
    private var disfatte = 0

    /** Per disfarla ci vuole un po', come per quelle vere: è lì in mezzo che arriva il secondo tocco. */
    private val lenta = object : Azione by AzioneFinta("azione_lenta") {
        override suspend fun annulla(ricevuta: String): Boolean {
            delay(50)
            disfatte++
            return true
        }
    }
    protected val azioni = listOf(luce, lenta)
    private var ora = 1_000L
    protected fun adesso() = ora++

    abstract val filo: Filo
    private suspend fun cose(quanti: Int = 200) = filo.flusso(quanti).first().map { it.cosa }

    @Test
    fun `ogni tipo di cosa torna com'era, nell'ordine in cui è arrivata`() = runTest {
        val tutte = listOf(
            CosaNelFilo.Domanda("Cosa c'è qui?", listOf(Allegato.Testo("ciao"), Allegato.Link("https://esempio.it", "Esempio"), Allegato.Immagine("content://foto/1", "image/png"), Allegato.File("content://file/2", "conto.pdf", "application/pdf", 1200))),
            CosaNelFilo.Risposta("Un conto", finita = true),
            CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina")),
            CosaNelFilo.Gruppo("64 notifiche", 64, listOf("Posta: due nuove", "Meteo"), "2026-12-22"),
            CosaNelFilo.Nota("Ho tolto il suono a Calcetto"),
        )
        tutte.forEach { filo.aggiungi(it) }
        assertEquals(tutte, cose())
        assertEquals("ne dà solo quanti se ne chiedono, i più recenti", tutte.takeLast(2), cose(2))
        val tardi = filo.aggiungi(CosaNelFilo.Nota("arrivata tardi"), quando = 1)
        assertEquals("sta all'ora che le si dà", tardi, filo.flusso(200).first().first())
        assertEquals(tardi, filo.leggi(tardi.id))
        filo.togli(tardi.id)
        assertEquals(null, filo.leggi(tardi.id))
    }

    @Test
    fun `una risposta cresce al suo posto, e può interrompersi`() = runTest {
        val id = filo.aggiungi(CosaNelFilo.Risposta("", finita = false)).id
        filo.aggiungi(CosaNelFilo.Nota("dopo"))
        assertTrue(filo.aggiorna(id, CosaNelFilo.Risposta("Sono", finita = false)))
        assertTrue(filo.aggiorna(id, CosaNelFilo.Risposta("Sono le", finita = true, errore = ErroreModello.RETE)))
        assertEquals(listOf(CosaNelFilo.Risposta("Sono le", true, ErroreModello.RETE), CosaNelFilo.Nota("dopo")), cose())
    }

    @Test
    fun `una cosa tolta sparisce, non si riscrive, e rimessa torna al suo posto`() = runTest {
        val prima = filo.aggiungi(CosaNelFilo.Nota("prima"))
        filo.aggiungi(CosaNelFilo.Nota("dopo"))
        assertEquals(prima, filo.leggi(prima.id))
        filo.togli(prima.id)
        assertEquals(null, filo.leggi(prima.id))
        assertFalse(filo.aggiorna(prima.id, CosaNelFilo.Nota("fantasma")))
        assertEquals(listOf(CosaNelFilo.Nota("dopo")), cose())
        repeat(2) { filo.rimetti(prima) }
        assertEquals(listOf(CosaNelFilo.Nota("prima"), CosaNelFilo.Nota("dopo")), cose())
        assertEquals("una cosa di ieri sta prima di quelle di oggi", 10L, filo.aggiungi(CosaNelFilo.Nota("ieri"), quando = 10).quando)
        assertEquals(CosaNelFilo.Nota("ieri"), cose().first())
    }

    @Test
    fun `le domande con un argomento si ritrovano dal suo indirizzo, e solo loro`() = runTest {
        val foto = Allegato.Immagine("file:///dati/allegati/1", "image/jpeg")
        val si = filo.aggiungi(CosaNelFilo.Domanda("Cos'è?", listOf(Allegato.Testo("a \"b\" /c"), foto)))
        filo.aggiungi(CosaNelFilo.Domanda("E questa?", listOf(foto.copy(indirizzo = foto.indirizzo + "2"))))
        filo.aggiungi(CosaNelFilo.Risposta(foto.indirizzo, finita = true))
        assertEquals(listOf(si), filo.conArgomento(foto.chi))
        assertEquals(listOf(si), filo.conArgomento("a \"b\" /c"))
    }

    @Test
    fun `Annulla disfa l'azione una volta sola, anche con due tocchi insieme`() = runTest {
        val id = filo.aggiungi(CosaNelFilo.Azione("Fatto", Disfa(lenta.nome, "1"))).id
        val esiti = List(2) { async { filo.annulla(id) } }.awaitAll()
        assertEquals(listOf(EsitoAnnulla.ANNULLATA, EsitoAnnulla.NIENTE_DA_ANNULLARE), esiti)
        assertEquals(1, disfatte)
        assertTrue((cose().single() as CosaNelFilo.Azione).annullata)
    }

    @Test
    fun `un'azione che non si riesce a disfare resta com'era, e il resto non si annulla`() = runTest {
        luce.siDisfa = false
        val si = CosaNelFilo.Azione("Luce accesa in cucina", Disfa(luce.nome, "cucina"))
        val id = filo.aggiungi(si).id
        assertEquals(EsitoAnnulla.NON_RIUSCITA, filo.annulla(id))
        assertEquals(si, cose().single())
        assertEquals("chi la sapeva disfare non c'è più", EsitoAnnulla.NON_RIUSCITA, filo.annulla(filo.aggiungi(CosaNelFilo.Azione("x", Disfa("sparita", "1"))).id))
        for (cosa in listOf(CosaNelFilo.Azione("App aperta"), CosaNelFilo.Nota("x"))) assertEquals(EsitoAnnulla.NIENTE_DA_ANNULLARE, filo.annulla(filo.aggiungi(cosa).id))
        assertEquals(EsitoAnnulla.NIENTE_DA_ANNULLARE, filo.annulla(999))
    }

    @Test
    fun `se ne legge un pezzo attorno a un evento, anche a uno che non c'è più`() = runTest {
        val id = (1..10).map { filo.aggiungi(CosaNelFilo.Nota("$it")).id }
        suspend fun note(id: Long?, prima: Int, dopo: Int) = filo.intorno(id, prima, dopo).first().let { t -> Triple(t.eventi.map { (it.cosa as CosaNelFilo.Nota).testo.toInt() }, t.dallInizio, t.finoAllaFine) }
        assertEquals(Triple(listOf(4, 5, 6, 7), false, false), note(id[4], 2, 2))
        assertEquals(Triple(listOf(8, 9, 10), false, true), note(null, 3, 5))
        assertEquals(Triple((1..10).toList(), true, true), note(id[4], 50, 50))
        filo.togli(id[4])
        assertEquals(Triple(listOf(3, 4, 6, 7), false, false), note(id[4], 2, 2))
        filo.togli(id[0])
        assertEquals(Triple(listOf(2, 3), true, false), note(id[0], 2, 2))
    }

    @Test
    fun `si cerca ogni parola, a metà, senza accenti né maiuscole, e i gruppi vengono dopo`() = runTest {
        val domanda = filo.aggiungi(CosaNelFilo.Domanda("Perché costa così?", listOf(Allegato.File("content://1", "Bolletta-luce.pdf", "application/pdf"))))
        val gruppo = CosaNelFilo.Gruppo("2 notifiche", 2, listOf("Posta: la bolletta", "Meteo"))
        filo.aggiungi(gruppo)
        filo.aggiungi(CosaNelFilo.Risposta("La **bolletta** è di giugno", finita = true))
        suspend fun trovate(frase: String) = filo.cerca(frase).map { it.cosa }
        assertEquals(listOf("Risposta", "Domanda", "Gruppo"), trovate("BOLLETTA").map { it::class.simpleName })
        assertEquals("il gruppo torna intero", gruppo, trovate("bolletta").last())
        for (frase in listOf("perche", "così bol", "luc", "Perche\u0301")) assertEquals(frase, listOf(domanda.cosa), trovate(frase))
        for (frase in listOf("", " \" ", "olletta", "bolletta luglio", "NOT OR (")) assertEquals(frase, emptyList<CosaNelFilo>(), trovate(frase))
        filo.togli(domanda.id)
        assertEquals("tolta, esce anche dalla ricerca", emptyList<CosaNelFilo>(), trovate("perche"))
        for (parola in listOf("Сергій", "Київ", "καλημέρα", "Nguyễn", "한국", "Müller")) {
            val nota = filo.aggiungi(CosaNelFilo.Nota("ciao $parola")).cosa
            for (frase in listOf(parola, parola.lowercase(), parola.dropLast(1))) assertEquals(frase, listOf(nota), trovate(frase))
        }
        assertEquals(1, trovate("nguyen").size)
    }
}

@RunWith(AndroidJUnit4::class)
class FiloFintoTest : FiloTest() {
    override val filo = FiloFinto(azioni = { azioni }, adesso = ::adesso)
}

@RunWith(AndroidJUnit4::class)
class FiloNellArchivioTest : FiloTest() {
    private val archivio = ServiziFinti(ApplicationProvider.getApplicationContext()).archivio
    override val filo = FiloNellArchivio(archivio.eventi(), { azioni }, ::adesso)

    @After
    fun chiudi() = archivio.close()
}
