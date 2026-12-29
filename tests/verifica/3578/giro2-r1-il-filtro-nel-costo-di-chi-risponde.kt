package red.filo.app.aree.filtro

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.Banco
import red.filo.app.aree.chiedi.Cassa
import red.filo.app.aree.chiedi.MODELLO
import red.filo.app.aree.chiedi.ModelloClaude
import red.filo.app.aree.chiedi.TETTO
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaSpesa

/** Si copia in android/app/src/test/kotlin/red/filo/app/aree/filtro/ e si lancia con android:test -- --tests. */
@RunWith(AndroidJUnit4::class)
class Giro2FiltroNelCostoTest {
    private suspend fun Banco.giudica() {
        val riga = RigaNotifica(chiave = "k", pacchetto = "finta.chat", canale = null, conversazione = "Calcetto", mittente = "Marco", titolo = null, testo = "ahah", coperta = false, quando = ora)
        servizi.modello.chiedi(richiesta(listOf(DaGiudicare(riga, null, emptyList())), "", "HAIKU", "abc")).collect()
    }

    @Test
    fun `r1 le notifiche giudicate non entrano nel costo al mese di chi risponde`() = conBanco {
        repeat(3) { giudica() }
        assertTrue("il filtro ha speso", servizi.archivio.spesa().di(PERCHE_DELLA_SPESA, 0) > 0)
        val cassa = Cassa(servizi.archivio.spesa(), servizi.impostazioni) { ora }
        assertNull("nessuna domanda ancora: non c'è un costo da dire", cassa.alMese(ModelloClaude.OPUS, cassa.ultimiGiorni().first()))
    }

    @Test
    fun `r1 una notifica giudicata non toglie dalla casa l'avviso che una domanda è ferma per il tetto`() = conBanco {
        servizi.impostazioni.scrivi(TETTO, 1)
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = ora - 60_000, modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 850_000))
        servizi.impostazioni.scrivi(MODELLO, ModelloClaude.FABLE)
        chiediEAspetta("uno")
        val avviso = proposte().single().testo
        assertTrue(avviso, "può superare il tetto" in avviso)
        ora += 1_000
        giudica()
        delay(100)
        assertEquals("la domanda è ancora ferma", avviso, proposte().single().testo)
    }
}
