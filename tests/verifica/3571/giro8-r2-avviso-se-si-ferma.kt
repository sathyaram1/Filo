package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto

@RunWith(AndroidJUnit4::class)
class Giro8R2Test {
    @Test
    fun `r2 chi è uscito sa che la risposta non è arrivata`() = conBanco {
        davanti.value = false
        server.poi(*Array(8) { rifiuto(529, "overloaded_error") })
        chiediEAspetta("come si monta la tenda inventata?")
        assertEquals("Non ci sono riuscito · Riprova", sotto()?.testo)
        assertTrue("nessun avviso", avvisi.isNotEmpty())
    }

    @Test
    fun `r2 chi è uscito sa che la risposta si è fermata a metà`() = conBanco {
        davanti.value = false
        server.poi(pezzi(parole("Primo passo, secondo passo"), perche = "max_tokens"))
        chiediEAspetta("come si monta la tenda inventata?")
        assertEquals("si è fermata a metà · Continua", sotto()?.testo)
        assertTrue("nessun avviso", avvisi.isNotEmpty())
    }
}
