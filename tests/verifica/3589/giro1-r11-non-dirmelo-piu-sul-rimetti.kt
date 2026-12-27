package red.filo.app.aree.casa

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.aree.qr.Qr
import red.filo.app.aree.qr.conIDomini
import red.filo.app.aree.qr.leAppDiTutti
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Il menu della casa: dove una proposta non porta il suo, la voce è «Non dirmelo più», che zittisce tutto il suo tipo. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R11 {
    @Test
    fun `r11 riaccesi i QR la riga di un codice torna, anche dopo la pressione lunga su «Rimetti»`() = runBlocking {
        val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
        val servizi = ServiziFinti(app, listOf(Qr))
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        val codici = Qr.di(servizi).codici
        val riga = LaRiga(servizi, app.getSharedPreferences("casa", Context.MODE_PRIVATE)) { System.currentTimeMillis() }
        suspend fun aspetta(fine: String) = withTimeout(5.seconds) { riga.riga.first { it?.testo?.endsWith(fine) == true } }!!.proposta!!

        codici.arrivano(listOf("https://menu.ristorante.it/12"), Da.FOTOCAMERA)
        aspetta("Apri menu.ristorante.it").menu!!.voci.single { it.testo == "Non guardare più i QR" }.alTocco()
        val rimetti = aspetta("· Rimetti")
        if (rimetti.menu == null) riga.maiPiu(rimetti)

        Qr.scrivi(servizi, Qr.INQUADRATI, true)
        codici.arrivano(listOf("https://biglietti.it"), Da.FOTOCAMERA)
        val dopo = withTimeoutOrNull(5.seconds) { riga.riga.first { it?.testo == "Apri biglietti.it" } }
        assertEquals("Apri biglietti.it", dopo?.testo)
    }
}
