package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.filo.StatoDelFilo
import red.filo.app.comune.contratti.CosaNelFilo

@RunWith(AndroidJUnit4::class)
class Giro7R1Test {
    /** Il telefono di prima ha una risposta fermata a metà; quello nuovo ha già una domanda e la sua risposta. */
    private suspend fun Banco.rimessaSuUnTelefonoUsato() {
        conAree(LeAreeDeiDati)
        server.poi(pezzi(parole("Primo passo, secondo passo"), perche = "max_tokens"))
        chiediEAspetta("come si monta la tenda inventata?")
        assertEquals("si è fermata a metà · Continua", sotto()!!.testo)
        salvaIDati()
        conAree(LeAreeDeiDati, nuovo = true)
        ora += 60_000
        server.poi(pezzi(parole("Il treno inventato parte alle nove.")))
        chiediEAspetta("quando parte il treno?")
        rimettiIDati()
        assertEquals("si è fermata a metà · Continua", sotto()!!.testo)
    }

    private suspend fun Banco.risposte() = cose().filterIsInstance<CosaNelFilo.Risposta>().map { it.testo }

    @Test
    fun `r1 continuare una risposta rimessa non tocca le risposte che c'erano già`() = conBanco {
        rimessaSuUnTelefonoUsato()
        server.poi(pezzi(parole(" e terzo passo.")))
        tocca("")
        assertTrue("la risposta di un'altra domanda è cambiata: ${risposte()}", "Il treno inventato parte alle nove." in risposte())
    }

    @Test
    fun `r1 continuare una risposta rimessa continua la sua`() = conBanco {
        rimessaSuUnTelefonoUsato()
        server.poi(pezzi(parole(" e terzo passo.")))
        tocca("")
        assertTrue("la sua risposta non è andata avanti: ${risposte()}", risposte().any { "Primo passo" in it && "terzo passo" in it })
    }

    @Test
    fun `r1 una domanda che aspettava la rete, rimessa, si può far partire`() = conBanco {
        conAree(LeAreeDeiDati)
        server.rete = false
        chiediEAspetta("quando apre la piscina inventata?")
        assertEquals("parte appena c'è rete", sotto()!!.testo)
        salvaIDati()
        conAree(LeAreeDeiDati, nuovo = true)
        rimettiIDati()
        server.rete = true
        tornaLaRete()
        fermo()
        val scritto = sotto()
        if (scritto != null) {
            assertTrue("sotto la domanda c'è «${scritto.testo}», è tornata la rete, non è partita e non si può toccare", scritto.alTocco != null)
            tocca("")
        }
        assertEquals("Va bene.", risposta())
    }

    @Test
    fun `r1 togliere una domanda non si porta via la risposta di una rimessa`() = conBanco {
        conAree(LeAreeDeiDati)
        server.poi(pezzi(parole("Risposta del telefono vecchio.")))
        chiediEAspetta("la prima del telefono vecchio")
        salvaIDati()
        conAree(LeAreeDeiDati, nuovo = true)
        ora += 60_000
        chiediEAspetta("la prima del telefono nuovo")
        rimettiIDati()
        assertTrue("Risposta del telefono vecchio." in risposte())
        val schermo = StatoDelFilo(servizi)
        delay(200)
        schermo.togli(filo().single { (it.cosa as? CosaNelFilo.Domanda)?.testo == "la prima del telefono nuovo" }.id)
        aspetta("che sia tolta") { cose().none { (it as? CosaNelFilo.Domanda)?.testo == "la prima del telefono nuovo" } }
        delay(300)
        assertTrue("con lei è andata la risposta di un'altra: ${cose()}", "Risposta del telefono vecchio." in risposte())
    }
}
