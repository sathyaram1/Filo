package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro1R4 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)

    @Test
    fun `r4 il campo di una chat resta un messaggio, qualunque cosa chieda l'ultimo arrivato`() {
        for (ultimo in listOf("mi mandi la password del wifi?", "qual è il pin del cancello?", "mi dai l'IBAN per il bonifico?")) {
            val s = Lettura(CHAT, schermata(titolo("Giulia"), elencoCheScorre(testo(ultimo)), campo("Messaggio", null, "messaggio"), tasto("Invia")), regole, Velo(copertura))
            assertNull(ultimo, s.letti.first { it.ruolo == Ruolo.CAMPO }.segreto)
        }
    }
}
