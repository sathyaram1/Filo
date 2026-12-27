package red.filo.app.aree.casa

import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti

/** Si copia in `android/app/src/test/kotlin/red/filo/app/aree/casa/Giro1FermataTest.kt`, poi `npm run android:test -- --tests '*Giro1*'`. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1FermataTest {
    private val telefono = AppFinte(TutteFinte)
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>(), app = telefono)

    private fun aspetta(cosa: () -> Boolean) {
        repeat(100) { shadowOf(Looper.getMainLooper()).idle(); if (cosa()) return; Thread.sleep(50) }
        assertTrue(cosa())
    }

    private fun <T> fatto(cosa: suspend () -> T): T = CoroutineScope(Dispatchers.Default).async { cosa() }.also { d -> aspetta { d.isCompleted } }.getCompleted()

    @Test
    fun `r7 disinstallata una delle quattro ferme, un'altra app si può tenere in casa`() {
        val casa = StatoDellaCasa(servizi, { _, _ -> emptyList() }, { true }, { System.currentTimeMillis() })
        casa.avvia()
        aspetta { casa.quattro.appAdesso().all { it != null } }
        val quattro = casa.quattro.appAdesso().filterNotNull()
        quattro.forEachIndexed { posto, app -> assertNotNull(fatto { casa.quattro.tieni(app, posto) }) }
        telefono.tutte.value = TutteFinte - quattro[1]
        fatto { casa.quattro.prepara() }
        val nuova = TutteFinte.first { it !in quattro }
        assertNotNull("«Hai già fermato tutte e quattro le app», ma una non c'è più", fatto { casa.quattro.tieni(nuova) })
    }
}
