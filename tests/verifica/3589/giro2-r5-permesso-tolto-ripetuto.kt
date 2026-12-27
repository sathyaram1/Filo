package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/qr/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro2R5 {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
    private val servizi = ServiziFinti(app, listOf(Qr))
    private val corpo = CorpoFinto()
    private val sguardo = Sguardo()

    @Volatile private var avanti = 0L
    private val adesso = { System.currentTimeMillis() + avanti }
    private val codici = Codici(servizi, Mosse(app, sguardo), adesso)

    @After
    fun spegni() = servizi.ambito.cancel()

    private suspend fun riga() = codici.proposte.first().perLaRiga(adesso()).firstOrNull()?.testo
    private suspend fun dopoUnGesto(): String? {
        corpo.inquadra()
        withTimeoutOrNull(4_000) { while (riga() == null) delay(30) }
        return riga()
    }

    @Test
    fun `r5 col permesso tolto Filo lo dice una volta sola, non a ogni gesto`() = runBlocking {
        servizi.permessi.stati[Permesso.FOTOCAMERA] = StatoPermesso.DATO
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        sguardo.davanti.value = true
        servizi.ambito.launch { Occhio(servizi, sguardo, codici, FotocameraFinta(), corpo, adesso).veglia() }
        delay(1_500)
        servizi.permessi.stati[Permesso.FOTOCAMERA] = StatoPermesso.NEGATO
        assertEquals("Non posso più leggere i QR · Riattiva", dopoUnGesto())
        avanti += 10 * 60_000
        assertNull("scaduta senza che nessuno la toccasse", riga())
        assertNull("dieci minuti dopo, un altro gesto", dopoUnGesto())
    }
}
