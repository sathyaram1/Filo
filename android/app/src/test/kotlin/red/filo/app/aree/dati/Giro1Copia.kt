package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.ServiziVeri
import red.filo.app.aree.ricerca.Motore
import red.filo.app.aree.riflessione.Argomento
import red.filo.app.aree.riflessione.Materiale
import red.filo.app.aree.riflessione.Riflessione
import red.filo.app.aree.riflessione.annulla
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaNotte
import red.filo.app.comune.archivio.RigaRiletta
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/dati/`. */
class AppConNotte : FiloApp() {
    override val elenco = listOf(Riflessione, Dati)
}

@RunWith(AndroidJUnit4::class)
@Config(application = AppConNotte::class)
class Giro1Copia {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val cartella = File(contesto.cacheDir, "prova").apply { mkdirs() }
    private val copia = File(cartella, "Filo.zip")
    private var servizi = ServiziVeri(contesto, listOf(Riflessione, Dati))
    private val lavori get() = servizi.lavoriSuiDati
    private val ora = LocalDate.of(2026, 3, 10).atTime(21, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

    @After
    fun dimentica() { Cancellazione.esito = null }

    private suspend fun salva() { lavori.salva(Uri.fromFile(copia)); lavori.aspetta(); assertTrue(lavori.salvataggio.value is Salvataggio.Fatto) }
    private suspend fun rimetti() { lavori.leggi(Uri.fromFile(copia)); lavori.aspetta(); lavori.aggiungi(); lavori.aspetta(); assertTrue(lavori.rimessa.value is Rimessa.Fatta) }

    private suspend fun app() = servizi.ricerca.scrivi("app", listOf(VoceDiRicerca("app", "finta.voltaria/P", TipoDiVoce.APP, "Voltaria", apri = Apertura.App("finta.voltaria", "P"))))
    private suspend fun trova(parola: String) = Motore(servizi.ricerca.leggi()).cerca(parola).risultati.map { it.voce.nome }

    private suspend fun unaNotte() {
        app()
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = ora, dove = RigaScelta.Dove.RICERCA, scelta = RigaScelta.Gesto.CHIESTA, cosa = "", frase = "bolletta"))
        servizi.ricerca.impara("app", "finta.voltaria/P", Parola("bolletta", Origine.MODELLO, 3))
        val evento = servizi.filo.aggiungi(CosaNelFilo.Azione("Stanotte ho imparato una parola che cercavi"))
        servizi.archivio.riflessione().run {
            scrivi(listOf(RigaImparata("ricerche", "app", "finta.voltaria/P", "bolletta", "Voltaria", "2026-03-11", ora + 1, 3, cercata = "bolletta")))
            scrivi(RigaNotte("2026-03-11", ora, evento.id, true, ricerche = 1))
            segnaRilette(listOf(RigaRiletta("ricerche", "ricerche", ora), RigaRiletta("ricerche", "app:finta.voltaria/P", ora)))
        }
    }

    @Test
    fun `r6 una parola annullata non torna a trovare rimettendo i dati da un file di prima`() = runBlocking {
        unaNotte()
        salva()
        servizi.annulla(servizi.archivio.riflessione().imparate().first(), annullata = true)
        rimetti()
        assertTrue(servizi.archivio.riflessione().imparate().first().single().annullata)
        assertEquals("l'elenco la dice annullata, e la ricerca", emptyList<String>(), trova("bolletta"))
    }

    @Test
    fun `r7 su un telefono nuovo le ricerche già rilette non si ripagano`() = runBlocking {
        unaNotte()
        salva()
        servizi.archivio.close()
        Cancellazione.riparti = {}
        val bytes = copia.readBytes()
        lavori.cancellaTutto()
        Cancellazione.completa(contesto)
        cartella.mkdirs()
        copia.writeBytes(bytes)
        servizi = ServiziVeri(contesto, listOf(Riflessione, Dati))
        rimetti()
        app()
        assertTrue("Voltaria" in trova("bolletta"))
        val argomento = Argomento.tutti(contesto).first { it.nome == "ricerche" }
        val lavoro = Materiale(servizi) { ora + 86_400_000 }.prossimo(argomento)
        assertFalse("la stessa ricerca di nuovo", "«bolletta»" in lavoro?.testo.orEmpty())
    }
}
