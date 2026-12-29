package red.filo.app.aree.chiedi

import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.azione
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.dati.Dati as AreaDati
import red.filo.app.aree.dati.Rimessa
import red.filo.app.aree.dati.Salvataggio
import red.filo.app.aree.dati.lavoriSuiDati
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo

/** Le domande di un telefono, salvate e rimesse su un altro che ne ha già di sue. */
@RunWith(AndroidJUnit4::class)
class DatiRimessiTest {
    private suspend fun Banco.salvaEPassaAUnAltro(sue: suspend Banco.() -> Unit) {
        val file = File(contesto.cacheDir, "copia.zip").apply { delete() }
        with(servizi.lavoriSuiDati) {
            salva(Uri.fromFile(file)); aspetta()
            assertEquals(Salvataggio.Fatto::class, salvataggio.value::class)
        }
        cambiaTelefono()
        ora += 60_000
        sue()
        with(servizi.lavoriSuiDati) {
            leggi(Uri.fromFile(file)); aspetta()
            assertEquals((rimessa.value as? Rimessa.Rifiutata)?.frase, Rimessa.DaConfermare::class, rimessa.value::class)
            aggiungi(); aspetta()
            assertEquals(Rimessa.Fatta::class, rimessa.value::class)
        }
    }

    private fun conIDati(vararg azioni: Azione, prova: suspend Banco.() -> Unit) = conBanco(*azioni) {
        spegni()
        inPiu = listOf(AreaDati)
        accendi()
        prova()
    }

    @Test
    fun `«Continua» su una risposta rimessa continua la sua, e il tetto resta il più basso`() = conIDati {
        servizi.impostazioni.scrivi(TETTO, 5)
        server.poi(pezzi(parole("Primo passo, secondo passo"), perche = "max_tokens"))
        chiediEAspetta("come si monta la tenda inventata?")
        salvaEPassaAUnAltro {
            servizi.impostazioni.scrivi(TETTO, 50)
            server.poi(pezzi(parole("Il treno inventato parte alle nove.")))
            chiediEAspetta("quando parte il treno?")
        }
        assertEquals(5, servizi.impostazioni.leggi(TETTO))
        assertEquals("si è fermata a metà · Continua", sotto()!!.testo)
        // L'ultima parola poteva essere a metà: chi continua la riscrive.
        server.poi(pezzi(parole("passo e terzo passo.")))
        tocca("")
        assertEquals(
            setOf("Primo passo, secondo passo e terzo passo.", "Il treno inventato parte alle nove."),
            cose().filterIsInstance<CosaNelFilo.Risposta>().map { it.testo }.toSet(),
        )
    }

    @Test
    fun `una domanda che aspettava la rete, rimessa, parte con un tocco e non da sola`() = conIDati {
        server.rete = false
        chiediEAspetta("quando apre la piscina inventata?")
        salvaEPassaAUnAltro {}
        tornaLaRete()
        fermo()
        assertEquals(0, server.richieste.size)
        assertEquals("non è partita · Riprova", sotto()!!.testo)
        tocca("")
        assertEquals("Va bene.", risposta())
    }

    /** Il file si può cambiare a mano: la domanda sopra il sì direbbe una cosa, e il sì ne farebbe un'altra. */
    @Test
    fun `un sì chiesto su un altro telefono non rientra, e un tocco lo richiede da capo`() {
        val messaggio = AzioneContata("manda_messaggio", Costo.IRREVERSIBILE)
        conIDati(messaggio) {
            val chiede = pezzi(azione("manda_messaggio", mapOf("a" to "Persona Inventata")), perche = "tool_use")
            server.poi(chiede, chiede)
            chiediEAspetta("scrivi a persona inventata")
            assertEquals(2, sotto()!!.risposte.size)
            salvaEPassaAUnAltro {}
            assertEquals("non è partita · Riprova" to 0, sotto()!!.let { it.testo to it.risposte.size })
            tocca("")
            tocca("Sì")
            assertEquals("Persona Inventata", messaggio.fatte.single().getString("a"))
        }
    }
}
