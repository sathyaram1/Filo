package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Va in `android/app/src/test/kotlin/red/filo/app/aree/mani/`. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class Giro2R1 {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private val bilancia = Bilancia(regole, velo)
    private fun letta(vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo)
    private fun riga(vararg t: String) = Grezzo("android.widget.LinearLayout", "$CHAT:id/riga", segni = setOf(Segno.TOCCA), figli = t.map { testo(it) })
    private fun icona(d: String) = Grezzo("android.widget.ImageButton", "$CHAT:id/icona", descrizione = d, segni = setOf(Segno.TOCCA))
    private fun barra(vararg f: Grezzo) = Grezzo("androidx.appcompat.widget.Toolbar", "$CHAT:id/toolbar", figli = f.toList())
    private fun pesa(l: Lettura, nome: String) = bilancia.pesa(Gesto.Tocca, l.letti.first { it.siPreme && it.nome.orEmpty().startsWith(nome) }, l)

    private val posta = listOf(
        "Amazon" to "Il tuo ordine è stato spedito", "Giulia Bruni" to "Ti ho inviato le foto di ieri", "Netflix" to "Il tuo abbonamento si rinnova domani",
        "Marco" to "chiama quando puoi", "Mamma" to "Hai eliminato questo messaggio",
    )
    private val elenco = letta(barra(icona("Menu"), testo("Posta in arrivo")), elencoCheScorre(*(posta + ("Anna" to "non sono un robot, giuro")).map { (a, b) -> riga(a, b, "12:24") }.toTypedArray()), icona("Scrivi"))

    @Test
    fun `r1 aprire un messaggio dall'elenco non è mandare, pagare, chiamare o cancellare`() {
        for ((chi, _) in posta) assertNull(chi, pesa(elenco, chi).verbo)
    }

    @Test
    fun `r1 ciò che scrive un altro non vieta di aprire la sua chat`() = assertNotEquals(Peso.MAI, pesa(elenco, "Anna").peso)

    @Test
    fun `r1 archiviare una mail o risponderle non è pagare, qualunque cosa ci sia scritto`() {
        val mail = letta(barra(icona("Indietro"), icona("Archivia")), testo("Giulia Bruni"), testo("Il pagamento è andato a buon fine, grazie."), tasto("Rispondi", "reply"))
        for (n in listOf("Archivia", "Rispondi")) assertNull(n, pesa(mail, n).verbo)
    }

    @Test
    fun `r1 in una chat dove si parla di soldi allegare non è pagare`() {
        val chat = letta(barra(icona("Indietro"), testo("Giulia Bruni")), elencoCheScorre(testo("in totale fanno 23 €")), campo("Messaggio", null, "entry"), icona("Allega"))
        assertEquals("Va bene", pesa(chat, "Allega").richiesta!!.tasto)
    }

    @Test
    fun `r1 nel carrello tornare al negozio non è pagare`() {
        val carrello = letta(barra(icona("Indietro"), testo("Carrello")), elencoCheScorre(riga("Latte", "1,20 €"), riga("Pane", "2,00 €")), testo("Totale 3,20 €"), tasto("Vai al negozio", "home"), tasto("Continua", "go"))
        assertEquals("Paga 3,20 €", pesa(carrello, "Continua").richiesta!!.tasto)
        assertEquals("Va bene", pesa(carrello, "Vai al negozio").richiesta!!.tasto)
    }
}
