package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.ServiziVeri
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.Azione
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Costo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Parametro
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.segui

private val fatte = mutableListOf<String>()

private object Accendi : Azione {
    override val nome = "accendi_luce"
    override val descrizione = "Accende la luce"
    override val parametri = emptyList<Parametro>()
    override val costo = Costo.SI_DISFA
    override suspend fun esegui(argomenti: JSONObject): EsitoAzione {
        fatte += argomenti.getString("dove")
        return EsitoAzione.Fatta("Accesa la luce")
    }
}

private object ConLuce : Area {
    override val nome = "luce"
    override fun azioni(servizi: Servizi): List<Azione> = listOf(Accendi)
}

class AppConLuce : FiloApp() {
    override val elenco = listOf(ConLuce, Dati)
}

/** Le parole di una riga del filo, arrivate da main, dentro una copia. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConLuce::class)
class Giro6Test {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val cartella = File(contesto.cacheDir, "prova").apply { mkdirs() }
    private val copia = File(cartella, "Filo.zip")
    private var servizi = ServiziVeri(contesto, listOf(ConLuce, Dati))
    private val lavori get() = servizi.lavoriSuiDati

    @After
    fun dimentica() {
        Cancellazione.esito = null
        fatte.clear()
    }

    private suspend fun ferma(testo: String, quando: Long): Long {
        val domanda = servizi.filo.aggiungi(CosaNelFilo.Domanda(testo))
        return servizi.archivio.frasi().aggiungi(RigaFrase(testo = testo, allegati = "[]", scritta = quando, evento = domanda.id, perche = ErroreModello.RETE))
    }

    private suspend fun primoTelefono() {
        val frase = ferma("accendi la luce", 1_790_000_000_000)
        servizi.filo.aggiungi(CosaNelFilo.Azione("Accendere la luce", seguiti = listOf(Seguito("Accendi", "accendi_luce", """{"dove":"cucina"}""", frase = frase))))
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = 5, dove = RigaScelta.Dove.AZIONI, scelta = RigaScelta.Gesto.APERTA, cosa = "app it.luce/Casa"))
        lavori.salva(Uri.fromFile(copia))
        lavori.aspetta()
        assertTrue("${lavori.salvataggio.value}", lavori.salvataggio.value is Salvataggio.Fatto)
        val salvata = copia.readBytes()
        servizi.archivio.close()
        Cancellazione.riparti = {}
        lavori.cancellaTutto()
        Cancellazione.completa(contesto)
        cartella.mkdirs()
        copia.writeBytes(salvata)
        servizi = ServiziVeri(contesto, listOf(ConLuce, Dati))
    }

    private suspend fun rimetti() {
        lavori.leggi(Uri.fromFile(copia))
        lavori.aspetta()
        lavori.aggiungi()
        lavori.aspetta()
        assertTrue("${lavori.rimessa.value}", lavori.rimessa.value is Rimessa.Fatta)
    }

    private suspend fun frasi() = servizi.archivio.frasi().tutte().first().map { it.testo }
    private suspend fun proposta() = servizi.filo.flusso().first().single { (it.cosa as? CosaNelFilo.Azione)?.testo == "Accendere la luce" }

    @Test
    fun `r1 il tocco su una proposta arrivata dalla copia non toglie dall'attesa la frase di un'altra domanda`() = runBlocking {
        primoTelefono()
        ferma("che film danno stasera", 1_790_000_500_000)
        rimetti()
        assertEquals(setOf("accendi la luce", "che film danno stasera"), frasi().toSet())
        val riga = proposta()
        (riga.cosa as CosaNelFilo.Azione).seguiti.firstOrNull()?.let { servizi.segui(riga.id, it) }
        assertTrue("è sparita dall'attesa la frase scritta su questo telefono, restano ${frasi()}, azioni partite $fatte", "che film danno stasera" in frasi())
    }

    @Test
    fun `ok su un telefono vuoto le parole di una riga rientrano e il tocco fa la sua azione una volta sola`() = runBlocking {
        primoTelefono()
        rimetti()
        assertEquals(RigaScelta.Dove.AZIONI, servizi.archivio.scelte().tutte().first { it.cosa == "app it.luce/Casa" }.dove)
        val riga = proposta()
        val parola = (riga.cosa as CosaNelFilo.Azione).seguiti.single()
        servizi.segui(riga.id, parola)
        servizi.segui(riga.id, parola)
        assertEquals(listOf("cucina"), fatte)
        assertEquals(emptyList<String>(), frasi())
    }
}
