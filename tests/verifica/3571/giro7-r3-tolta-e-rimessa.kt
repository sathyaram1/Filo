package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.filo.StatoDelFilo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Rientro

@RunWith(AndroidJUnit4::class)
class Giro7R3Test {
    private suspend fun Banco.domanda() = filo().single { it.cosa is CosaNelFilo.Domanda }.id

    @Test
    fun `r3 una domanda in attesa, tolta e rimessa a rete tornata, parte`() = conBanco {
        val schermo = StatoDelFilo(servizi)
        delay(200)
        server.rete = false
        chiediEAspetta("quando apre la piscina inventata?")
        val id = domanda()
        schermo.togli(id)
        aspetta("che sia tolta") { cose().isEmpty() && aperte().isEmpty() }
        delay(300)
        tornaLaRete()
        delay(300)
        schermo.rimetti(id)
        aspetta("che sia tornata") { cose().isNotEmpty() && aperte().isNotEmpty() || risposta() != null }
        delay(1_000)
        fermo()
        assertEquals("la rete c'è, e sotto la domanda si legge «${sotto()?.testo}»", "Va bene.", risposta())
    }

    @Test
    fun `r3 una domanda in corso, tolta e rimessa, non resta ad aspettare una rete che c'è`() = conBanco {
        val schermo = StatoDelFilo(servizi)
        delay(200)
        val resto = CountDownLatch(1)
        server.poi(pezzi(parole("La piscina inventata ", "apre alle nove."), aspetta = resto))
        chiedi("quando apre la piscina inventata?")
        aspetta("che arrivino le prime parole") { risposta() != null }
        val id = domanda()
        schermo.togli(id)
        aspetta("che sia tolta") { cose().isEmpty() && aperte().isEmpty() }
        resto.countDown()
        fermo()
        delay(300)
        schermo.rimetti(id)
        aspetta("che sia tornata") { cose().any { it is CosaNelFilo.Domanda } }
        delay(1_000)
        fermo()
        val scritto = sotto()
        assertEquals("sotto la domanda si legge «${scritto?.testo}» e non si può toccare", true, scritto == null || scritto.alTocco != null)
    }

    @Test
    fun `r4 il tetto di spesa rientra solo se abbassa quello di qui`() = assertEquals(Rientro.IL_PIU_BASSO, TETTO.rientro)

    @Test
    fun `r4 rimettendo i dati vale il tetto più basso`() = conBanco {
        conAree(LeAreeDeiDati)
        servizi.impostazioni.scrivi(TETTO, 5)
        chiediEAspetta("ciao")
        salvaIDati()
        conAree(LeAreeDeiDati, nuovo = true)
        servizi.impostazioni.scrivi(TETTO, 50)
        rimettiIDati()
        assertEquals(5, servizi.impostazioni.leggi(TETTO))
    }

    @Test
    fun `r5 una risposta rimessa resta della sua domanda`() = conBanco {
        conAree(LeAreeDeiDati)
        chiediEAspetta("la prima del telefono vecchio")
        salvaIDati()
        conAree(LeAreeDeiDati, nuovo = true)
        ora += 60_000
        chiediEAspetta("la prima del telefono nuovo")
        rimettiIDati()
        val eventi = filo()
        val vecchia = eventi.single { (it.cosa as? CosaNelFilo.Domanda)?.testo == "la prima del telefono vecchio" }.id
        assertEquals("le domande a cui rispondono", 1, eventi.count { (it.cosa as? CosaNelFilo.Risposta)?.domanda == vecchia })
    }
}
