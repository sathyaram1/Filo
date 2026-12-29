package red.filo.app.aree.riflessione

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.chiedi.ServerFinto.Companion.parole
import red.filo.app.aree.chiedi.ServerFinto.Companion.pezzi
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.chiedi.conBanco
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.aree.ricerca.Motore
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.archivio.RigaRiletta
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Consumo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.finti.ServiziFinti

/**
 * Verifica di #3584, giro 2. Il numero nel titolo è quello del rilievo. Si corre copiandola come `Giro2VerificaTest.kt` fra le
 * prove dell'area riflessione, poi `npm run android:test -- --tests "*Giro2VerificaTest"`.
 */
@RunWith(AndroidJUnit4::class)
class Giro2VerificaTest {
    private fun app(nome: String, pacchetto: String, vararg imparate: String) =
        VoceDiRicerca("app", "$pacchetto/Principale", TipoDiVoce.APP, nome, apri = Apertura.App(pacchetto, "Principale")).let { v ->
            v.copy(parole = v.parole + imparate.map { Parola(it, Origine.MODELLO, 3) })
        }

    private val bluetooth = VoceDiRicerca("impostazioni", "bluetooth", TipoDiVoce.IMPOSTAZIONE, "Cuffie e altri dispositivi", apri = Apertura.App("finta.impostazioni", "Bluetooth"))
        .let { it.copy(parole = it.parole + Parola("Bluetooth", Origine.NOME) + Parola("collegare", Origine.NOME)) }

    @Test
    fun `r1 una frase lasciata a metà e mai mandata non esce di notte`() = runBlocking {
        val lette = mutableListOf<String>()
        val modello = object : Modello {
            override fun chiedi(richiesta: Richiesta) = flow {
                lette += (richiesta.messaggi.single() as Messaggio.DellUtente).testo
                emit(Pezzo.Testo("""{"fine":true}"""))
                emit(Pezzo.Fine(Consumo("finto", 1, 1, 1)))
            }
        }
        val servizi = ServiziFinti(ApplicationProvider.getApplicationContext(), listOf(Ricerca, Riflessione), modello = modello)
        val scritto = "scrivi a voltaria che non pago più, sono rimasto senza lavoro"
        servizi.ricerca.scrivi("app", listOf(app("Voltaria", "finta.voltaria")))
        assertEquals("la barra aveva trovato qualcosa", listOf("Voltaria"), Motore(servizi.ricerca.leggi()).cerca(scritto).risultati.map { it.voce.nome })
        servizi.bozza.scrivi(scritto)
        (servizi.aree.risultati as Cercatore).mettiDaParte()
        withTimeout(10_000) { while (servizi.archivio.scelte().di(Dove.RICERCA).first().isEmpty()) { shadowOf(android.os.Looper.getMainLooper()).idle(); delay(10) } }
        Notte(servizi).lavora()
        assertFalse("non l'ha mandata a nessuno", lette.any { "senza lavoro" in it })
        servizi.chiudi()
    }

    @Test
    fun `r2 la parola imparata scritta con un errore trova la sua app`() {
        val motore = Motore(listOf(app("Voltaria", "finta.voltaria", "bolletta"), bluetooth))
        assertEquals("scritta giusta", listOf("Voltaria"), motore.cerca("bolletta").risultati.map { it.voce.nome })
        assertEquals("Voltaria", motore.cerca("bolleta").risultati.firstOrNull()?.voce?.nome)
    }

    @Test
    fun `r3 una parola qualunque che somiglia a una imparata non apre quell'app con Invio`() {
        val motore = Motore(listOf(app("Filmoteca", "finta.film", "serie"), app("Pacchi", "finta.pacchi", "bollettino")))
        for (scritta in listOf("ferie", "bonetti")) assertNull("«$scritta» va a Filo", motore.cerca(scritta).accesa?.voce?.nome)
    }

    private fun nonSiPerde(stato: Int, errore: String) = conBanco {
        inPiu = listOf(Riflessione)
        spegni()
        accendi()
        servizi.ricerca.scrivi("app", listOf(app("Voltaria", "finta.voltaria")))
        servizi.archivio.riflessione().segnaRilette(listOf(RigaRiletta("ricerche", "app:finta.voltaria/Principale", 0)))
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = ora - 3_600_000, dove = Dove.RICERCA, scelta = Gesto.CHIESTA, cosa = "", frase = "bolletta"))
        val notte = { runBlocking { Notte(servizi, { ora }, ZoneId.systemDefault()).lavora() } }
        repeat(2) {
            server.poi(rifiuto(stato, errore))
            notte()
            ora += 24 * 3_600_000L
        }
        server.poi(pezzi(parole("""{"trova":"a1","cercata":"r1","parole":{"bolletta":3}}""" + "\n" + """{"fine":true}""")))
        notte()
        assertTrue("il servizio è tornato, e «bolletta» si impara", servizi.archivio.riflessione().imparate().first().any { it.testo == "bolletta" })
    }

    @Test
    fun `r4 servizio occupato due notti di fila, la ricerca non va persa`() = nonSiPerde(529, "overloaded_error")

    @Test
    fun `r4 modello ritirato due notti di fila, la ricerca non va persa`() = nonSiPerde(404, "not_found_error")
}
