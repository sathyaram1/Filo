package red.filo.app.aree.casa

import android.content.Context
import android.content.Intent
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti

/** Si copia in `android/app/src/test/kotlin/red/filo/app/aree/casa/Giro1QuattroTest.kt`, poi `npm run android:test -- --tests '*Giro1*'`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1QuattroTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private var ora = alle(14, 23)
    private val passaggi = dueSettimane().map { Passaggio(it.pacchetto, Passaggio.Tipo.DAVANTI, it.quando) }
    private val servizi = ServiziFinti(contesto, app = AppFinte(TutteFinte)).also { it.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO }

    private fun aspetta(cosa: () -> Boolean) {
        repeat(100) { shadowOf(Looper.getMainLooper()).idle(); if (cosa()) return; Thread.sleep(50) }
        assertTrue(cosa())
    }

    /**
     * Prima di diventare la casa Filo è un'app come le altre: in disparte, da Android 14 degli avvisi sullo schermo gli
     * arriva solo l'ultimo, «acceso», quando torna davanti. Lo spegnimento della notte non lo sa.
     */
    @Test
    fun `r3 la mattina dopo ci sono le app della mattina, anche se dello spegnimento non è arrivato l'avviso`() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val casa = StatoDellaCasa(servizi, { da, a -> passaggi.filter { it.quando in da..a } }, { true }, { ora })
        casa.avvia()
        aspetta { casa.quattro.appAdesso().all { it != null } }
        casa.comparsa()
        assertEquals(DiSera.toSet(), casa.quattro.appAdesso().toSet())
        ora = alle(15, 8, 5)
        contesto.sendBroadcast(Intent(Intent.ACTION_SCREEN_ON))
        shadowOf(Looper.getMainLooper()).idle()
        casa.comparsa()
        Thread.sleep(1_500)
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(DiMattina.map { it.nome }.toSet(), casa.quattro.appAdesso().map { it?.nome }.toSet())
    }
}
