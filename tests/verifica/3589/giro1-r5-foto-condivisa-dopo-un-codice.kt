package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.chi
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

/** Con una foto nella barra la casa disegna solo la prima riga, e solo se parla di quella foto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R5 {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }

    @Test
    fun `r5 il codice della foto appena condivisa si vede anche se poco prima ne ho inquadrato un altro`() = runBlocking {
        val servizi = ServiziFinti(app, listOf(Qr))
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        val codici = Codici(servizi, Mosse(app, Sguardo()))
        codici.arrivano(listOf("https://menu.ristorante.it/12"), Da.FOTOCAMERA)
        val foto = Allegato.Immagine("content://foto/1", "image/jpeg")
        servizi.bozza.allega(foto)
        codici.arrivano(listOf("https://biglietti.it"), Da.FOTO, foto.chi)
        val prima = codici.proposte.first().perLaRiga(System.currentTimeMillis()).first()
        assertEquals("Apri biglietti.it" to true, prima.testo to prima.nellaBarra)
    }
}
