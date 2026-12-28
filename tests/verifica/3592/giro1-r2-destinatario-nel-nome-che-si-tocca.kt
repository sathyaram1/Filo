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
class Giro1R2 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)

    private fun che(id: String, vararg figli: Grezzo) = Grezzo("android.widget.LinearLayout", "$CHAT:id/$id", segni = setOf(Segno.TOCCA), figli = figli.toList())
    private fun icona(d: String, id: String) = Grezzo("android.widget.ImageButton", "$CHAT:id/$id", descrizione = d, segni = setOf(Segno.TOCCA))

    /** Fatta come WhatsApp: toccando il nome in alto si apre la scheda della persona. */
    @Test
    fun `r2 in una chat dove il nome in alto si tocca, la conferma dice a chi va`() {
        val s = Lettura(CHAT, schermata(
            Grezzo("androidx.appcompat.widget.Toolbar", "$CHAT:id/toolbar", figli = listOf(
                icona("Torna indietro", "back"),
                che("conversation_contact", testo("Giulia Bruni", "conversation_contact_name"), testo("online", "conversation_contact_status")),
                icona("Videochiama", "video"), icona("Chiama", "call"), icona("Altre opzioni", "menu"),
            )),
            elencoCheScorre(che("riga", testo("a che ora?"), testo("12:24"))),
            Grezzo("android.widget.LinearLayout", figli = listOf(icona("Emoji", "emoji"), campo("Messaggio", "arrivo alle 9", "entry"), icona("Allega", "attach"), icona("Invia", "send"))),
        ), regole, velo)
        val r = Bilancia(regole, velo).pesa(Gesto.Tocca, s.letti.last(), s).richiesta!!
        assertEquals("arrivo alle 9", r.testo)
        assertEquals("a Giulia Bruni", r.aChi)
    }
}
