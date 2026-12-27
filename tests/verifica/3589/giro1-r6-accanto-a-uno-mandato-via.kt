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
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R6 {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
    private val menu = "https://menu.ristorante.it/12"
    private val wifi = "WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;"

    /** Gli stessi due passi di quando la fotocamera legge: subito ciò che si vede al volo, poi la stessa immagine guardata con calma. */
    @Test
    fun `r6 mandato via il menu, il Wi-Fi accanto si propone anche se si legge un attimo dopo`() = runBlocking {
        val servizi = ServiziFinti(app, listOf(Qr))
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        val codici = Codici(servizi, Mosse(app, Sguardo()))
        suspend fun prima() = codici.proposte.first().perLaRiga(System.currentTimeMillis()).firstOrNull()
        codici.arrivano(listOf(menu), Da.FOTOCAMERA)
        prima()!!.alVia!!()
        codici.arrivano(listOf(menu), Da.FOTOCAMERA)
        codici.accanto(listOf(menu, wifi))
        assertEquals("Collegati al Wi-Fi Bar Roma", prima()?.testo)
    }
}
