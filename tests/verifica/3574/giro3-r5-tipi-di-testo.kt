package red.filo.app.aree.condividere

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Componente
import red.filo.app.comune.ComponentiAndroid

@RunWith(AndroidJUnit4::class)
@Config(application = ConCondividere::class)
class Giro3TipiDiTestoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    /** I nomi che Android e le app danno a file di testo che Filo, una volta ricevuti, legge. */
    @Test
    fun `r5 Filo compare per i file di testo che non si chiamano text`() {
        ComponentiAndroid(app).accendi(Componente.CONDIVIDI)
        fun compare(tipo: String) = app.packageManager.queryIntentActivities(Intent(Intent.ACTION_SEND).setType(tipo).setPackage(app.packageName), 0).isNotEmpty()
        val tipi = listOf("application/rtf", "application/javascript", "application/x-yaml", "application/x-subrip", "application/sql", "application/gpx+xml", "application/xhtml+xml", "message/rfc822")
        assertEquals("Filo non compare per", emptyList<String>(), tipi.filterNot(::compare))
    }
}
