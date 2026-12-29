package red.filo.app.aree.riflessione

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.archivio.RigaRiletta
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.finti.ServiziFinti

/** Verifica di #3584, giro 2. Il numero nel titolo è quello del rilievo. */
@RunWith(AndroidJUnit4::class)
class Giro2VerificaTest {
    private fun app(nome: String, pacchetto: String) = VoceDiRicerca("app", "$pacchetto/Principale", TipoDiVoce.APP, nome, apri = Apertura.App(pacchetto, "Principale"))

    @Test
    fun `servizio occupato due notti di fila, la ricerca non va persa`() = conBanco {
        inPiu = listOf(Riflessione)
        spegni()
        accendi()
        servizi.ricerca.scrivi("app", listOf(app("Voltaria", "finta.voltaria")))
        servizi.archivio.riflessione().segnaRilette(listOf(RigaRiletta("ricerche", "app:finta.voltaria/Principale", 0)))
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = ora - 3_600_000, dove = Dove.RICERCA, scelta = Gesto.CHIESTA, cosa = "", frase = "bolletta"))
        val notte = { runBlocking { Notte(servizi, { ora }, ZoneId.systemDefault()).lavora() } }
        repeat(2) {
            server.poi(rifiuto(529, "overloaded_error"))
            notte()
            ora += 24 * 3_600_000L
        }
        server.poi(pezzi(parole("""{"trova":"a1","cercata":"r1","parole":{"bolletta":3}}""" + "\n" + """{"fine":true}""")))
        notte()
        println("VERIFICA richieste ${server.richieste.size}")
        assertTrue("il servizio è tornato, e «bolletta» si impara", servizi.archivio.riflessione().imparate().first().any { it.testo == "bolletta" })
    }

    @Test
    fun `una frase lasciata a metà e mai mandata non esce di notte`() = runBlocking {
        val lette = mutableListOf<String>()
        val modello = object : Modello {
            override fun chiedi(richiesta: Richiesta) = kotlinx.coroutines.flow.flow {
                lette += (richiesta.messaggi.single() as Messaggio.DellUtente).testo
                emit(Pezzo.Testo("""{"fine":true}"""))
                emit(Pezzo.Fine(Consumo("finto", 1, 1, 1)))
            }
        }
        val servizi = ServiziFinti(ApplicationProvider.getApplicationContext(), listOf(Ricerca, Riflessione), modello = modello)
        servizi.ricerca.scrivi("app", listOf(app("Voltaria", "finta.voltaria")))
        val cercatore = servizi.aree.risultati as Cercatore
        servizi.bozza.scrivi("scrivi a giulia che gli esami sono andati male, non dirlo a mamma")
        cercatore.mettiDaParte()
        withTimeout(10_000) { while (servizi.archivio.scelte().di(Dove.RICERCA).first().isEmpty()) { shadowOf(android.os.Looper.getMainLooper()).idle(); delay(10) } }
        Notte(servizi).lavora()
        println("VERIFICA uscito:\n${lette.joinToString("\n---\n")}")
        println("VERIFICA pagina: ${Riflessione.vociDiPagina(servizi).first().sotto!!.first()}")
        assertFalse("non l'ha mandata a nessuno", lette.any { "esami" in it })
        servizi.chiudi()
    }
}
