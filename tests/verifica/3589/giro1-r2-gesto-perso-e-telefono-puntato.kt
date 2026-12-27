package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

/** I sensori vanno avanti da soli, come su un telefono: chi inquadra si muove quando vuole, non quando Filo ha cominciato ad ascoltare. L'orologio si passa a mano: quello di Robolectric sta fermo, e la pausa non finirebbe mai. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R2 {
    private class TelefonoInMano : Corpo {
        @Volatile private var siMuoveFino = 0L

        fun muovi(millis: Long) { siMuoveFino = System.currentTimeMillis() + millis }
        override fun concede() = true
        override fun scosse(): Flow<Scossa> = flow {
            while (true) {
                val t = System.currentTimeMillis()
                val quanto = if (t < siMuoveFino) 2f else 0.1f
                val k = t / 40
                emit(Scossa(t, quanto * if (k % 2 == 0L) 1 else -1, 2f + quanto * if (k % 3 == 0L) 1 else -1, 9.6f))
                delay(40)
            }
        }
    }

    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini().also { it.leAppDiTutti() }
    private val servizi = ServiziFinti(app, listOf(Qr)).also {
        it.permessi.stati[Permesso.FOTOCAMERA] = StatoPermesso.DATO
        it.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
    }
    private val fotocamera = FotocameraFinta()
    private val telefono = TelefonoInMano()
    private val sguardo = Sguardo()
    private val codici = Codici(servizi, Mosse(app, sguardo))

    @After
    fun spegni() = servizi.ambito.cancel()

    private suspend fun riga() = codici.proposte.first().perLaRiga(System.currentTimeMillis()).firstOrNull()?.testo
    private suspend fun entro(secondi: Int): String? {
        withTimeoutOrNull(secondi * 1000L) { while (riga() == null) delay(50) }
        return riga()
    }

    @Test
    fun `r2 la casa compare mentre porto il telefono sul codice, e poi resto puntato`() = runBlocking {
        fotocamera.vede = codici("https://menu.ristorante.it/12")
        servizi.ambito.launch { Occhio(servizi, sguardo, codici, fotocamera, telefono, System::currentTimeMillis).veglia() }
        telefono.muovi(650)
        sguardo.davanti.value = true
        assertEquals("sette secondi fermo sul codice", "Apri menu.ristorante.it", entro(7))
    }

    @Test
    fun `r2 la prima volta miro male, correggo subito, e poi resto puntato`() = runBlocking {
        servizi.ambito.launch { Occhio(servizi, sguardo, codici, fotocamera, telefono, System::currentTimeMillis).veglia() }
        sguardo.davanti.value = true
        delay(1_500)
        telefono.muovi(700)
        withTimeoutOrNull(5_000) { while (fotocamera.accensioni.get() == 0 || fotocamera.accesa) delay(20) }
        assertEquals("il primo tentativo c'è stato, a vuoto", 1, fotocamera.accensioni.get())
        fotocamera.vede = codici("https://menu.ristorante.it/12")
        delay(500)
        telefono.muovi(700)
        assertEquals("dodici secondi fermo sul codice, con la pausa finita da sette", "Apri menu.ristorante.it", entro(12))
    }
}
