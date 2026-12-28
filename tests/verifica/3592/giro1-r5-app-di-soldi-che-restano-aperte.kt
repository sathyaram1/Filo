package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R5 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val regole = Regole.da(contesto, Copertura.da(contesto))

    @Test
    fun `r5 le app che tengono soldi sono mai, come le banche`() {
        val app = listOf("io.metamask" to "MetaMask", "com.ledger.live" to "Ledger Live", "com.bybit.app" to "Bybit", "com.okinc.okex.gp" to "OKX", "com.robinhood.android" to "Robinhood", "com.directa.trading" to "Directa")
        assertEquals(emptyList<String>(), app.filterNot { (p, n) -> regole.giudica(p, n, "red.filo.app", false, emptyMap()).fissa }.map { it.second })
    }
}
