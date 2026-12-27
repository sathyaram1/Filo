package red.filo.app.aree.qr

import org.junit.Assert.assertTrue
import org.junit.Test

/** Foto condivise 1600×1200, com'è una foto passata da WhatsApp. Va in `android/app/src/test/kotlin/red/filo/app/aree/qr/`. */
class Giro3R3 {
    private val foto = Inquadratura("foto", "https://menu.ristorante.it/tavolo/12?lingua=it", lato = 220.0)

    /** La mano si sposta mentre si scatta: ogni punto è la media di [quanto] punti vicini. */
    private fun Luce.mossa(quanto: Int) = Luce(ByteArray(punti.size) { i -> (0 until quanto).sumOf { k -> punti[i / larga * larga + (i % larga + k).coerceAtMost(larga - 1)].toInt() and 255 }.div(quanto).toByte() }, larga, alta)

    private fun nonTace(nome: String, luce: (Int) -> Luce) {
        val esiti = List(4) { i -> luce(i).let { Lettore.aFondo(it).isNotEmpty() || Lettore.ceMaNonSiLegge(it) } }
        assertTrue("$nome: Filo tace in ${esiti.count { !it }} foto su 4", esiti.count { it } >= 3)
    }

    /** A 4 lo dice: è la sola sfocatura provata finora. */
    @Test
    fun `r3 poco più sfocato`() = nonTace("sfocata 4,6") { foto.copy(sfocata = 4.6).vista(it, 1600, 1200) }

    @Test
    fun `r3 molto sfocato`() = nonTace("sfocata 5,5") { foto.copy(sfocata = 5.5).vista(it, 1600, 1200) }

    /** Due quadratini del codice, che qui ne fanno sedici punti l'uno. */
    @Test
    fun `r3 mosso`() = nonTace("mossa") { foto.vista(it, 1600, 1200).mossa(33) }
}
