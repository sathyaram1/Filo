package red.filo.app.comune

import android.app.Application
import android.content.Context
import androidx.core.content.edit
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.qr.Qr
import red.filo.app.comune.contratti.Impostazione

/** Un telefono nuovo parte spento; uno dove Filo si usava già non perde ciò che aveva acceso. */
@RunWith(AndroidJUnit4::class)
class PartenzeTest {
    private val contesto = ApplicationProvider.getApplicationContext<Application>()
    private val prima = listOf(Qr.INQUADRATI, Qr.SCHERMATE)
    private fun impostazioni() = ImpostazioniAndroid(contesto)
    private fun avvio() = impostazioni().also { Partenze.tieniQuelleDiPrima(contesto, it, prima) }

    /** L'app di prova è già partita una volta, e se lo ricorda. */
    @Before
    fun maiAperto() = listOf("partenze", "impostazioni").forEach { contesto.getSharedPreferences(it, Context.MODE_PRIVATE).edit(commit = true) { clear() } }

    @Test
    fun `su un telefono nuovo i QR sono spenti, anche al secondo avvio`() {
        assertEquals(listOf(false, false), prima.map(avvio()::leggi))
        impostazioni().scrivi(Impostazione.testo("prova.usata"), "sì")
        assertEquals(listOf(false, false), prima.map(avvio()::leggi))
    }

    @Test
    fun `chi li aveva accesi senza averli mai toccati se li ritrova, e chi li aveva spenti pure`() {
        impostazioni().scrivi(Impostazione.testo("prova.usata"), "sì")
        impostazioni().scrivi(Qr.SCHERMATE, false)
        assertEquals(listOf(true, false), prima.map(avvio()::leggi))
        impostazioni().scrivi(Qr.INQUADRATI, false)
        assertFalse("spenti dopo, restano spenti", avvio().leggi(Qr.INQUADRATI))
    }
}
