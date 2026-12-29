package red.filo.app.aree.voce

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.azioni.AzioniAllOra
import red.filo.app.aree.azioni.installa
import red.filo.app.comune.contratti.Ascolto

/** Le prove del giro 2. Le lancia giro2-*.spec.mjs, che copia questo file fra le prove dell'app. */
@RunWith(AndroidJUnit4::class)
class VerificaDueTest {
    @Test
    fun `r1 chi tocca Riprova dopo un Continua a voce andato a vuoto non perde ciò che aveva scritto`() = conLaVoce {
        servizi.bozza.scrivi("Avvisa la Bruni che tardo")
        barra.continua(25)
        aspetta("che ascolti") { orecchio.aperto }
        orecchio.taci(8.5)
        aspetta("che lo dica") { riga() == "Non ho sentito parole · Riprova" }
        aRiposo()
        assertEquals("Avvisa la Bruni che tardo", scritto)
        server.sente = { "mezz'ora" }
        barra.riga.proposte.first().single().alTocco()
        aspetta("che riascolti") { orecchio.aperto }
        orecchio.parla(1.0)
        orecchio.taci(2.5)
        aspetta("che parta") { mandate.isNotEmpty() }
        assertTrue("È partito «${mandate.single().first}»; nella barra «$scritto», a metà $aMeta", (listOf(mandate.single().first, scritto) + aMeta).any { "Avvisa la Bruni che tardo" in it })
    }

    @Test
    fun `r2 con una radio che parla in fondo l'ascolto si ferma quando chi chiede ha finito`() = conLaVoce {
        server.sente = { "Avvisa la Bruni che tardo" }
        ascolta()
        // Coi 2.500 di Android per 90 decibel: 72 chi parla col telefono in mano, 57 la radio nella stanza.
        orecchio.parla(3.0, forte = 445)
        orecchio.parla(20.0, forte = 80)
        aspetta("che smetta di ascoltare") { !orecchio.aperto }
    }

    @Test
    fun `x frasi senza modello`() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        app.installa("Orologio")
        val esiti = mutableListOf<String>()
        conLaVoce(inPiu = listOf(AzioniAllOra { 0L })) {
            for (f in listOf(
                "Timer, ehm, dieci minuti.", "Ehm... timer... dieci minuti.", "Metti un timer di, ehm, dieci minuti.", "Timer di 10 minuti.", "Timer da 10 minuti.", "Accendi la torcia.",
                "Sveglia alle 7.30.", "Sveglia alle 7:30.", "Sveglia alle sette e mezza.", "Sveglia, ehm, alle sette.", "Timer 1 ora e 30 minuti.", "Timer un'ora e mezza.", "Timer 90 secondi.", "Timer di 10 minuti, grazie.", "Imposta un timer di 10 minuti.", "Alza il volume.",
            )) {
                val p = pulisci(f)
                val c = servizi.aree.capisci(p)
                esiti += "$f -> $p -> ${c?.azione?.nome} ${c?.argomenti}   | scritta senza ehm: ${servizi.aree.capisci(f.lowercase().replace("ehm, ", "").trimEnd('.'))?.azione?.nome}"
            }
        }
        println("ESITI\n" + esiti.joinToString("\n"))
    }

    @Test
    fun `x consenti dal permesso con del testo`() = conLaVoce {
        servizi.bozza.scrivi("Avvisa la Bruni")
        // Un'altra app tiene il microfono, si riprova.
        barra.continua(15)
        aspetta("che ascolti") { orecchio.aperto }
        orecchio.prendi()
        aRiposo()
        println("RIGA ${riga()} barra «$scritto»")
        server.sente = { "che tardo" }
        barra.riga.proposte.first().single().alTocco()
        aspetta("che riascolti") { orecchio.aperto }
        orecchio.parla(1.0)
        orecchio.taci(2.5)
        aspetta("che parta") { mandate.isNotEmpty() }
        println("PARTITA ${mandate} barra «$scritto» a metà $aMeta")
    }

    @Test
    fun `x rete che cade mentre si continua a voce`() = conLaVoce {
        servizi.bozza.scrivi("Avvisa la Bruni")
        server.rete = false
        barra.continua(15)
        aspetta("che ascolti") { orecchio.aperto }
        orecchio.parla(1.0)
        orecchio.prendi()
        aRiposo()
        delay(200)
        println("NON PARTE: riga ${riga()} barra «$scritto» filo ${nelFilo()}")
        server.rete = true
        server.sente = { "che tardo" }
        rete.emit(Unit)
        delay(1500)
        println("DOPO: barra «$scritto» a metà $aMeta mandate $mandate filo ${nelFilo()} stato ${stato == Ascolto.Riposo}")
    }

    @Test
    fun `x tocco durante una trascrizione lenta`() = conLaVoce {
        server.ritardo = 4_000
        server.sente = { "Avvisa la Bruni" }
        ascolta()
        orecchio.parla(1.0)
        delay(100)
        barra.tocca()
        aspetta("trascrive") { stato is Ascolto.Trascrive }
        val t = System.nanoTime()
        barra.tocca()
        aRiposo()
        println("FERMATA dopo ${(System.nanoTime() - t) / 1_000_000} ms, barra «$scritto»")
    }
}
