package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class Giro7R4Test {
    @Test
    fun `r4 rimettendo i dati vale il tetto più basso`() = conBanco {
        conAree(LeAreeDeiDati)
        servizi.impostazioni.scrivi(TETTO, 5)
        chiediEAspetta("ciao")
        salvaIDati()
        conAree(LeAreeDeiDati, nuovo = true)
        servizi.impostazioni.scrivi(TETTO, 50)
        rimettiIDati()
        assertEquals(5, servizi.impostazioni.leggi(TETTO))
    }
}
