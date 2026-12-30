package red.filo.app.aree.voce

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.CosaNelFilo

@RunWith(AndroidJUnit4::class)
class AscoltaTest {
    private suspend fun BancoDellaVoce.voci() = barra.sotto.first().mapValues { (_, s) -> s.risposte.single() }

    @Test
    fun `chi ha chiesto a voce trova «Ascolta», che legge le parole anche mentre arrivano e si ferma`() = conLaVoce {
        server.sente = { "Che differenza c'è?" }
        detta()
        aspetta("che parta") { mandate.isNotEmpty() }
        aRiposo()
        val aVoce = servizi.filo.flusso().first().single().id
        val scritta = servizi.filo.aggiungi(CosaNelFilo.Domanda("Una scritta"), null).id
        val risposta = servizi.filo.aggiungi(CosaNelFilo.Risposta("Il **primo** costa meno. Lo dice", finita = false, domanda = aVoce), null).id
        servizi.filo.aggiungi(CosaNelFilo.Risposta("Una risposta scritta, che non si legge.", finita = true, domanda = scritta), null)
        aspetta("«Ascolta» sotto quella sola") { voci().keys == setOf(risposta) }
        assertEquals("Ascolta", voci().values.single().testo)
        assertEquals("mai da solo", emptyList<String>(), parlante.dette)

        voci().values.single().alTocco()
        aspetta("la prima frase") { parlante.dette.isNotEmpty() }
        assertEquals("Ferma", voci().values.single().testo)
        servizi.filo.aggiorna(risposta, CosaNelFilo.Risposta("Il **primo** costa meno. Lo dice [l'annuncio](https://esempio.invalid/x).", finita = true, domanda = aVoce))
        aspetta("che finisca") { voci().values.single().testo == "Ascolta" }
        assertEquals(listOf("Il primo costa meno.", "Lo dice l'annuncio."), parlante.dette)

        parlante.dura = 60_000
        voci().values.single().alTocco()
        aspetta("che rilegga") { parlante.dette.size == 3 }
        // Non deve trascrivere sé stesso.
        ascolta()
        aspetta("che la lettura si fermi") { voci().values.single().testo == "Ascolta" }
        barra.trattieni()
        aRiposo()
        assertNull(riga())
    }
}
