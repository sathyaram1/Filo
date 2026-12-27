package red.filo.app.aree.qr

import org.junit.Assert.assertTrue
import org.junit.Test

/** Foto condivise 1600×1200, com'è una foto passata da WhatsApp. Va in `android/app/src/test/kotlin/red/filo/app/aree/qr/`. */
class Giro2R1 {
    private val foto = Inquadratura("foto", "https://menu.ristorante.it/tavolo/12?lingua=it", lato = 220.0)

    private fun Luce.coperta(x0: Double, y0: Double, x1: Double, y1: Double, quanto: Int): Luce {
        val nuovi = punti.copyOf()
        for (y in (y0 * alta).toInt() until (y1 * alta).toInt()) for (x in (x0 * larga).toInt() until (x1 * larga).toInt()) nuovi[y * larga + x] = quanto.toByte()
        return Luce(nuovi, larga, alta)
    }

    /** O lo legge, o dice che c'è: in tre scatti su quattro, che la mano si sposta un poco ogni volta. */
    private fun nonTace(nome: String, q: Inquadratura, danno: (Luce) -> Luce = { it }) {
        val esiti = (0 until 4).map { i -> danno(q.vista(i, 1600, 1200)).let { Lettore.aFondo(it).isNotEmpty() || Lettore.ceMaNonSiLegge(it) } }
        assertTrue("$nome: Filo tace in ${esiti.count { !it }} foto su 4", esiti.count { it } >= 3)
    }

    @Test
    fun `r1 macchiato in mezzo e fotografato di sbieco`() = nonTace("di sbieco", foto.copy(piega = 35.0)) { it.coperta(0.43, 0.41, 0.59, 0.61, 40) }

    @Test
    fun `r1 con un adesivo sopra e girato di dodici gradi`() = nonTace("girato", foto.copy(gira = 12.0)) { it.coperta(0.5, 0.5, 0.66, 0.74, 230) }

    @Test
    fun `r1 sfocato`() = nonTace("sfocato", foto.copy(sfocata = 4.0))

    @Test
    fun `r1 lontano`() = nonTace("lontano", foto.copy(lato = 60.0))
}
