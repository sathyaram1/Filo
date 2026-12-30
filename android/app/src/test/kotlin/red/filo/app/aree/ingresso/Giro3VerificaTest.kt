package red.filo.app.aree.ingresso

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** Rilievo r1 del terzo giro. */
@RunWith(AndroidJUnit4::class)
class Giro3VerificaTest {
    /** Il telefono è occupato, come quando Filo parte: chi ha una chiave sua non deve chiedere un posto lo stesso. */
    @Test
    fun `r1 con una chiave propria nessuna apertura chiede un posto`() {
        val occupato = CoroutineScope(Dispatchers.Default)
        repeat(32) { occupato.launch { while (isActive) { Thread.sleep(1); yield() } } }
        var chiesti = 0
        try {
            repeat(APERTURE) {
                conPosto(conChiaveTua = true) {
                    apri()
                    delay(150)
                    if (server.quante("walletRedeem") > 0) chiesti++
                }
            }
        } finally {
            occupato.cancel()
        }
        assertEquals("aperture su $APERTURE in cui ha chiesto un posto", 0, chiesti)
    }

    private companion object {
        const val APERTURE = 100
    }
}
