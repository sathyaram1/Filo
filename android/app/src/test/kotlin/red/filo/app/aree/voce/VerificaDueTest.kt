package red.filo.app.aree.voce

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Ascolto

/** Le prove del giro 2. Le lancia giro2-*.spec.mjs, che copia questo file fra le prove dell'app. */
@RunWith(AndroidJUnit4::class)
class VerificaDueTest {
    private val scritta = "Avvisa la Bruni che tardo"

    /** Tocca «Riprova», detta il resto, e guarda che ciò che era scritto sia ancora da qualche parte. */
    private suspend fun BancoDellaVoce.riprovaENonPerde() {
        aRiposo()
        assertEquals(scritta, scritto)
        server.sente = { "mezz'ora" }
        barra.riga.proposte.first().single().alTocco()
        aspetta("che riascolti") { orecchio.aperto }
        orecchio.parla(1.0)
        orecchio.taci(2.5)
        aspetta("che parta") { mandate.isNotEmpty() }
        val dove = listOf(mandate.single().first, scritto) + aMeta
        assertTrue("È partito «${mandate.single().first}»; nella barra «$scritto», fra le frasi a metà $aMeta", dove.any { scritta in it })
    }

    @Test
    fun `r1 Riprova dopo un Continua a voce in cui non si è sentito niente non butta il testo scritto`() = conLaVoce {
        servizi.bozza.scrivi(scritta)
        barra.continua(scritta.length)
        aspetta("che ascolti") { orecchio.aperto }
        orecchio.taci(8.5)
        aspetta("che lo dica") { riga() == "Non ho sentito parole · Riprova" }
        riprovaENonPerde()
    }

    @Test
    fun `r1 Riprova dopo un Continua a voce col microfono preso da una chiamata non butta il testo scritto`() = conLaVoce {
        servizi.bozza.scrivi(scritta)
        barra.continua(scritta.length)
        aspetta("che ascolti") { orecchio.aperto }
        orecchio.prendi()
        aspetta("che lo dica") { riga() == "Un'altra app sta usando il microfono · Riprova" }
        riprovaENonPerde()
    }

    @Test
    fun `r2 con una radio che parla nella stanza l'ascolto si ferma quando chi chiede ha finito`() = conLaVoce {
        server.sente = { scritta }
        ascolta()
        // Coi 2.500 di Android per 90 decibel: 72 chi parla col telefono in mano, 57 la radio.
        orecchio.parla(3.0, forte = 445)
        orecchio.parla(20.0, forte = 80)
        aspetta("che smetta di ascoltare") { !orecchio.aperto }
    }

    @Test
    fun `r3 un tocco mentre trascrive con la rete lenta si vede subito`() = conLaVoce {
        server.ritardo = 15_000
        server.sente = { scritta }
        ascolta()
        orecchio.parla(1.0)
        aspetta("che senta") { barra.livello.value > 0.3f }
        barra.tocca()
        aspetta("che trascriva") { stato is Ascolto.Trascrive }
        barra.tocca()
        aspetta("che la barra risponda al tocco") { stato !is Ascolto.Trascrive }
    }
}
