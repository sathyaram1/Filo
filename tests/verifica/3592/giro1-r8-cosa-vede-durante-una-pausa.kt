package red.filo.app.aree.mani

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast
import red.filo.app.comune.SenzaAree
import red.filo.app.finti.ServiziFinti

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R8 {
    @Test
    fun `r8 Cosa vede qui Filo, chiesto mentre un compito è in pausa, fa qualcosa o dice perché no`() {
        val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Application>())
        servizi.impostazioni.scrivi(Portineria.SCELTE, """{"$CHAT":"USA","finta.altra":"USA"}""")
        val telefono = TelefonoFinto(davanti = "altra", schermata = chat()).apply { lenta = 1_000 }
        val ambito = CoroutineScope(Dispatchers.Default + Job())
        val motore = Mani.motore(servizi, telefono, InsegnaFinta(), ambito)
        Mani.collegato.value = motore
        try {
            Mani.guarda(servizi, CHAT)
            runBlocking { delay(500) }
            telefono.succede(Interruzione.TOCCO)
            val pausa = motore.stato.value
            assertTrue("$pausa", pausa is Stato.Pausa)
            Mani.guarda(servizi, "finta.altra")
            runBlocking { delay(3_000) }
            assertTrue("non è successo niente: ${motore.stato.value}", "Apri finta.altra" in telefono.fatti || motore.stato.value != pausa || ShadowToast.shownToastCount() > 0)
        } finally {
            motore.ferma()
            Mani.collegato.value = null
            ambito.cancel()
        }
    }
}
