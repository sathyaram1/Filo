package red.filo.app.comune.contratti

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RicercaNellArchivio
import red.filo.app.finti.FonteFinta
import red.filo.app.finti.RicercaFinta
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.voceFinta

/** Le stesse prove per la tabella vera e per quella finta. */
abstract class RicercaTest {
    abstract val tabella: TabellaDiRicerca
    private suspend fun nomi() = tabella.leggi().map { it.nome }.sorted()
    private suspend fun parole(nome: String) = tabella.leggi().single { it.nome == nome }.parole.toSet()

    @Test
    fun `una voce torna com'era, in ogni modo di aprirsi`() = runTest {
        val voci = listOf(
            VoceDiRicerca("prova", "a", TipoDiVoce.APP, "Bussola", "Strumenti", Icona.App("finta.bussola", "Principale"), listOf(Parola("Bussola", Origine.NOME), Parola("nord", Origine.MODELLO)), 0.5, Apertura.App("finta.bussola", "Principale")),
            VoceDiRicerca("prova", "b", TipoDiVoce.PERSONA, "Persona Inventata", icona = Icona.Immagine("content://foto/1"), apri = Apertura.Intento("intent:#Intent;end")),
            VoceDiRicerca("prova", "c", TipoDiVoce.FILO, "Impostazioni di Filo", apri = Apertura.Schermata("dati", "aspetto")),
        )
        tabella.scrivi("prova", voci)
        assertEquals(voci, tabella.leggi().sortedBy { it.chiave }.map { v -> v.copy(parole = v.parole.sortedBy { it.testo }) })
    }

    @Test
    fun `una fonte che riscrive toglie le sue voci sparite e non tocca quelle delle altre`() = runTest {
        val fonte = FonteFinta()
        fonte.aggiorna(tabella)
        FonteFinta("altra", listOf("Torcia")).aggiorna(tabella)
        fonte.nomi = listOf("Bussola")
        fonte.aggiorna(tabella)
        assertEquals(listOf("Bussola", "Torcia"), nomi())
        assertThrows(IllegalArgumentException::class.java) { runBlocking { tabella.scrivi("finta", listOf(voceFinta("Intrusa", "altra"))) } }
    }

    @Test
    fun `una parola imparata resta quando la fonte riscrive, e si dimentica`() = runTest {
        val nord = Parola("nord", Origine.UTENTE)
        tabella.impara("finta", "bussola", nord)
        val fonte = FonteFinta()
        repeat(2) { fonte.aggiorna(tabella) }
        assertEquals(setOf(Parola("Bussola", Origine.NOME), nord), parole("Bussola"))
        assertEquals(setOf(Parola("Calcolatrice", Origine.NOME)), parole("Calcolatrice"))
        for (peso in 1..3) tabella.impara("finta", "bussola", Parola("sud", Origine.MODELLO, peso))
        assertEquals("un peso nuovo prende il posto di quello di prima", setOf(Parola("Bussola", Origine.NOME), nord, Parola("sud", Origine.MODELLO, 3)), parole("Bussola"))
        tabella.dimentica("finta", "bussola", "sud")
        tabella.dimentica("finta", "bussola", "nord", Origine.UTENTE)
        tabella.dimentica("finta", "bussola", "Bussola")
        assertEquals("il nome non si dimentica", setOf(Parola("Bussola", Origine.NOME)), parole("Bussola"))
    }

    @Test
    fun `dimenticare la parola del modello lascia quella uguale insegnata dall'utente`() = runTest {
        FonteFinta().aggiorna(tabella)
        for (origine in listOf(Origine.UTENTE, Origine.MODELLO)) tabella.impara("finta", "bussola", Parola("nord", origine))
        tabella.dimentica("finta", "bussola", "nord")
        assertEquals(setOf(Parola("Bussola", Origine.NOME), Parola("nord", Origine.UTENTE)), parole("Bussola"))
    }

    @Test
    fun `una parola del modello scritta dalla fonte resta, e si dimentica come le altre`() = runTest {
        val bussola = voceFinta("Bussola")
        tabella.scrivi("finta", listOf(bussola.copy(parole = bussola.parole + Parola("nord", Origine.MODELLO))))
        tabella.scrivi("finta", listOf(bussola))
        assertEquals(setOf(Parola("Bussola", Origine.NOME), Parola("nord", Origine.MODELLO)), parole("Bussola"))
        tabella.dimentica("finta", "bussola", "nord")
        assertEquals(setOf(Parola("Bussola", Origine.NOME)), parole("Bussola"))
    }

    @Test
    fun `due voci con la stessa chiave sono una, l'ultima`() = runTest {
        tabella.scrivi("finta", listOf(voceFinta("Bussola"), voceFinta("Bussola").copy(sottotitolo = "Strumenti")))
        assertEquals(listOf("Strumenti"), tabella.leggi().map { it.sottotitolo })
    }
}

@RunWith(AndroidJUnit4::class)
class RicercaFintaTest : RicercaTest() {
    override val tabella = RicercaFinta()
}

@RunWith(AndroidJUnit4::class)
class RicercaNellArchivioTest : RicercaTest() {
    private val archivio = ServiziFinti(ApplicationProvider.getApplicationContext()).archivio
    override val tabella = RicercaNellArchivio(archivio.ricerca())

    @After
    fun chiudi() = archivio.close()
}
