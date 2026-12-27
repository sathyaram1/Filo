package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.ServiziVeri
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.casa.LeQuattro
import red.filo.app.aree.casa.Musica
import red.filo.app.aree.casa.SenzaAree
import red.filo.app.aree.casa.TutteFinte
import red.filo.app.aree.casa.Uso
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaGiorno
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti

/** I rilievi del giro 4. La lancia giro4-r1-copia-e-aree-nuove.spec.mjs, che la mette fra le prove dell'app e poi la toglie. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro4Test {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copia = File(File(contesto.cacheDir, "prova").apply { mkdirs() }, "Filo.zip")

    private fun Servizi.salva() = runBlocking {
        lavoriSuiDati.run { salva(Uri.fromFile(copia)); aspetta(); assertTrue("${salvataggio.value}", salvataggio.value is Salvataggio.Fatto) }
    }

    private fun Servizi.rimetti(): Rimessa = runBlocking {
        lavoriSuiDati.run {
            leggi(Uri.fromFile(copia)); aspetta()
            assertTrue("si legge: ${(rimessa.value as? Rimessa.Rifiutata)?.frase}", rimessa.value is Rimessa.DaConfermare)
            aggiungi(); aspetta()
            rimessa.value
        }
    }

    @Test
    fun `r1 un'app ferma in casa su due telefoni, in posti diversi, non torna doppia rimettendo la copia`() = runBlocking {
        var ora = 1_790_000_000_000
        suspend fun telefono(nome: String): Pair<ServiziFinti, LeQuattro> {
            val servizi = ServiziFinti(contesto, app = AppFinte(TutteFinte))
            val ricordo = contesto.getSharedPreferences(nome, Context.MODE_PRIVATE)
            return servizi to LeQuattro(servizi, Uso(servizi, { _, _ -> emptyList() }, ricordo) { ora }, ricordo, { true }, { ora }).also { it.avvia() }
        }
        val (vecchio, prime) = telefono("casa_vecchia")
        prime.tieni(Musica, 0)
        vecchio.salva()
        ora += 60_000
        val (servizi, quattro) = telefono("casa_nuova")
        // «Tienila qui», dov'è.
        quattro.tieni(Musica)
        assertEquals(listOf(Musica.chiave), quattro.bloccate.first().filterKeys { it != 0 }.values.toList())
        assertTrue(servizi.rimetti() is Rimessa.Fatta)
        ora += 3_600_000
        quattro.schermoSpento()
        quattro.prepara()
        quattro.siAccende()
        val nomi = quattro.appAdesso().map { it?.nome }
        println("GIRO4 le quattro dopo: $nomi, ferme ${quattro.bloccate.first()}")
        assertEquals("le quattro app: $nomi", nomi.distinct(), nomi)
    }

    private suspend fun ServiziFinti.righe() = Ascolto.proposte(this).single().proposte.first().map { it.testo }

    @Test
    fun `r2 la riga non racconta le interruzioni di un altro telefono, e non perde la sua`() = runBlocking {
        val adesso = System.currentTimeMillis()
        val vecchio = ServiziFinti(contesto)
        vecchio.archivio.ascolto().aggiungi(RigaBuco(da = adesso - 5 * 3_600_000, a = adesso - 3_600_000, causa = RigaBuco.Causa.CHIUSO))
        vecchio.salva()

        val nuovo = ServiziFinti(contesto).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
        assertTrue(nuovo.rimetti() is Rimessa.Fatta)
        val dalVecchio = nuovo.righe()

        val senza = ServiziFinti(contesto).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.NEGATO }
        senza.archivio.ascolto().aggiungi(RigaBuco(da = adesso - 60_000, causa = RigaBuco.Causa.PERMESSO))
        val prima = senza.righe()
        assertTrue(senza.rimetti() is Rimessa.Fatta)
        val dopo = senza.righe()
        println("GIRO4 telefono nuovo: $dalVecchio; senza permesso, prima $prima, dopo $dopo")
        assertEquals("un telefono nuovo", emptyList<String>(), dalVecchio)
        assertEquals("un telefono a cui è stato tolto il permesso", prima, dopo)
    }

    @Test
    fun `r3 tolto dal filo un giorno rimesso, la copia si rimette ancora`() = runBlocking {
        val servizi = ServiziVeri(contesto, listOf(Dati))
        val giorno = LocalDate.of(2026, 9, 21).toString()
        val evento = servizi.filo.aggiungi(CosaNelFilo.Gruppo("1 notifica", 1, emptyList(), riferimento = giorno, schermata = Ascolto.ELENCO, soloQui = true), 1_790_000_000_000)
        servizi.archivio.ascolto().scrivi(RigaGiorno(giorno, evento.id, evento.quando, "1 notifica"))
        servizi.archivio.notifiche().aggiungi(
            RigaNotifica(chiave = "k", pacchetto = "it.chat", canale = null, conversazione = null, mittente = null, titolo = "Anna", testo = "ci sei?", coperta = false, quando = 1_790_000_000_000, giorno = giorno),
        )
        servizi.salva()
        servizi.filo.togli(evento.id)
        val esito = servizi.rimetti()
        println("GIRO4 rimessa dopo aver tolto il giorno: ${(esito as? Rimessa.NonRiuscita)?.frase ?: esito}")
        assertTrue("rimessa: ${(esito as? Rimessa.NonRiuscita)?.frase}", esito is Rimessa.Fatta)
    }
}
