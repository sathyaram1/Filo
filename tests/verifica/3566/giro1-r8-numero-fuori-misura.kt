package red.filo.app.verifica

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.finti.ImpostazioniFinte

@RunWith(AndroidJUnit4::class)
class NumeroFuoriMisura {
    @Test
    fun `r8 un numero fuori misura si rifiuta o si tiene al limite, non torna a quello di partenza`() {
        val tetto = Impostazione.intero("prova.tetto", 20, 1..1000)
        val impostazioni = ImpostazioniFinte().apply { scrivi(tetto, 500) }
        runCatching { impostazioni.scrivi(tetto, 5000) }
        assertTrue("letto: ${impostazioni.leggi(tetto)}", impostazioni.leggi(tetto) in listOf(500, 1000))
    }
}
