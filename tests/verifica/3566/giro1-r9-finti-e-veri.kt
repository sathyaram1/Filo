package red.filo.app.verifica

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RicercaNellArchivio
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TabellaDiRicerca
import red.filo.app.finti.AzioneFinta
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.RicercaFinta
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.voceFinta

@RunWith(AndroidJUnit4::class)
class FintiEVeri {
    private fun vera() = RicercaNellArchivio(ServiziFinti(ApplicationProvider.getApplicationContext()).archivio.ricerca())
    private suspend fun TabellaDiRicerca.parole() = leggi().single().parole.map { it.testo }.toSet()
    private val conBolletta = voceFinta("Luce").copy(parole = listOf(Parola("Luce", Origine.NOME), Parola("bolletta", Origine.MODELLO)))

    @Test
    fun `r9 la ricerca finta e quella vera danno la stessa cosa`() = runBlocking {
        val esiti = listOf(RicercaFinta(), vera()).map { t ->
            t.scrivi("finta", listOf(conBolletta))
            t.scrivi("finta", listOf(voceFinta("Luce")))
            val riscritta = t.parole()
            t.scrivi("finta", listOf(conBolletta))
            t.dimentica("finta", "luce", "bolletta")
            riscritta to t.parole()
        }
        assertEquals(esiti[1], esiti[0])
    }

    @Test
    fun `r9 due tocchi su Annulla disfano una volta sola anche nel filo finto`() = runTest {
        var volte = 0
        val lenta = object : Azione by AzioneFinta() {
            override suspend fun annulla(ricevuta: String): Boolean { volte++; delay(100); return true }
        }
        val filo = FiloFinto(azioni = { listOf(lenta) })
        val id = filo.aggiungi(CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina"))).id
        List(2) { async { filo.annulla(id) } }.awaitAll()
        assertEquals(1, volte)
    }
}
