package red.filo.app.aree.ingresso

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class Giro3VerificaTest {
    /** Il posto resta di altri: chi ha una chiave sua non chiede niente, a nessuna apertura. */
    @Test
    fun `r1 con una chiave propria nessuna apertura chiede un posto`() {
        var chiesti = 0
        repeat(APERTURE) {
            conPosto(conChiaveTua = true) {
                apri()
                delay(60)
                if (server.quante("walletRedeem") > 0) chiesti++
            }
        }
        assertEquals("aperture su $APERTURE in cui ha chiesto un posto", 0, chiesti)
    }

    private companion object {
        const val APERTURE = 300
    }
}
