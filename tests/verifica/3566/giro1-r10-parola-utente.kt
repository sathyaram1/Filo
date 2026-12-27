package red.filo.app.verifica

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RicercaNellArchivio
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.voceFinta

@RunWith(AndroidJUnit4::class)
class ParolaDellUtente {
    @Test
    fun `r10 annullare la parola del modello lascia quella insegnata dall'utente`() = runBlocking {
        val tabella = RicercaNellArchivio(ServiziFinti(ApplicationProvider.getApplicationContext()).archivio.ricerca())
        tabella.scrivi("finta", listOf(voceFinta("Govinda")))
        tabella.impara("finta", "govinda", Parola("fratello", Origine.UTENTE))
        tabella.impara("finta", "govinda", Parola("fratello", Origine.MODELLO))
        tabella.dimentica("finta", "govinda", "fratello")
        assertTrue("fratello" in tabella.leggi().single().parole.map { it.testo })
    }
}
