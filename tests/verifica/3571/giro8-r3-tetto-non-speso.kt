package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaSpesa

@RunWith(AndroidJUnit4::class)
class Giro8R3Test {
    /** Tetto 1 $, spesi 0,85: con Fable la domanda non ci sta, con Haiku sì. */
    private suspend fun Banco.nonCiSta() {
        servizi.impostazioni.scrivi(TETTO, 1)
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 850_000))
        conModello("Fable", "quanto pesa la torre inventata?")
        assertTrue("è ferma per il tetto", aperte().single().perche.name == "TETTO")
    }

    private suspend fun Banco.conModello(quale: String, frase: String) {
        val prima = filo().size
        servizi.bozza.scrivi(frase)
        aspetta("i modelli") { domande.menu.first().voci.any { quale in it.testo } }
        domande.menu.first().voci.first { quale in it.testo }.alTocco()
        aspetta("che la domanda sia salva") { filo().size > prima }
        fermo()
        aspetta("che le impostazioni arrivino") { delay(200); true }
    }

    @Test
    fun `r3 il tetto non si dice speso finché non lo è`() = conBanco {
        nonCiSta()
        val scritto = sotto()?.testo.orEmpty()
        assertTrue("speso 0,85 $ di 1 $, e sotto si legge «$scritto»", !scritto.startsWith("Speso il tetto"))
    }

    @Test
    fun `r3 la casa non dice speso il tetto mentre le altre domande hanno risposta`() = conBanco {
        nonCiSta()
        ora += 60_000
        conModello("Haiku", "che ore sono?")
        assertEquals("Va bene.", risposta())
        val righe = proposte().map { it.testo }
        assertTrue("Filo ha appena risposto, e in casa si legge $righe", righe.none { it.startsWith("Speso il tetto") })
    }
}
