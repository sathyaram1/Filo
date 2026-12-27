package red.filo.app.aree.dati

import android.app.Application
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.servizi

/** Lo SQLite del telefono (due database insieme, la copia e il giornale) e i suoi file, che sul computer sono altri. */
@RunWith(AndroidJUnit4::class)
class DatiSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun ciòCheSiSalvaSiRimetteESiAnnulla() = runBlocking {
        val lavori = app.servizi.lavoriSuiDati
        val notifiche = app.servizi.archivio.notifiche()
        val chiave = "prova|${System.nanoTime()}"
        suspend fun una() = notifiche.ultima(chiave)
        val copia = File(app.filesDir, "prova.zip")
        try {
            notifiche.aggiungi(RigaNotifica(chiave = chiave, pacchetto = "it.chat", canale = null, conversazione = "Calcetto", mittente = "Persona", titolo = null, testo = "ci sei? ☂️", coperta = false, quando = 1_790_000_000_123))
            val prima = una()!!

            lavori.salva(Uri.fromFile(copia))
            lavori.aspetta()
            assertTrue((lavori.salvataggio.value as? Salvataggio.NonRiuscito)?.frase.orEmpty(), lavori.salvataggio.value is Salvataggio.Fatto)
            notifiche.togli(prima.id)

            lavori.leggi(Uri.fromFile(copia))
            lavori.aspetta()
            assertEquals(1L, (lavori.rimessa.value as Rimessa.DaConfermare).anteprima.novita.notifiche.nuove)
            lavori.aggiungi()
            lavori.aspetta()
            val fatta = lavori.rimessa.value as Rimessa.Fatta
            assertEquals(prima, una()!!.copy(id = prima.id))

            assertEquals(EsitoAnnulla.ANNULLATA, app.servizi.filo.annulla(fatta.evento!!))
            assertEquals(null, una())
        } finally {
            una()?.let { notifiche.togli(it.id) }
            copia.delete()
        }
        Unit
    }
}
