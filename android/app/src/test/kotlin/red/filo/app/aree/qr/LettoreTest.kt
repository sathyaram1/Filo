package red.filo.app.aree.qr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LettoreTest {
    /** Dieci immagini: quante ne arrivano nei due secondi, tolto il tempo che la fotocamera ci mette ad accendersi. */
    @Test
    fun `dei trenta codici storti, piccoli, lucidi, al buio e su uno schermo ne legge almeno ventisei`() {
        val letti = TRENTA.map { q ->
            val trovati = (0 until 10).asSequence().map { Lettore.alVolo(q.vista(it), it) }.firstOrNull { it.isNotEmpty() }.orEmpty()
            assertTrue("${q.nome}: letto male", trovati.all { it.testo == q.testo })
            q.nome to trovati.isNotEmpty()
        }
        assertTrue("non letti: ${letti.filter { !it.second }.map { it.first }}", letti.count { it.second } >= 26)
    }

    @Test
    fun `più codici insieme si leggono tutti, per primo quello in mezzo`() {
        val testi = listOf("https://menu.ristorante.it", "WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;", "MX-20418-B")
        val letti = Lettore.aFondo(codici(*testi.toTypedArray())).map { it.testo }
        assertEquals(testi.first(), letti.first())
        assertEquals(testi.toSet(), letti.toSet())
    }

    private fun Luce.grande(volte: Int) = (larga * volte).let { l -> Luce(ByteArray(l * alta * volte) { i -> punti[i / l / volte * larga + i % l / volte] }, l, alta * volte) }
    private fun Luce.girata() = Luce(ByteArray(punti.size) { i -> punti[i % alta * larga + i / alta] }, alta, larga)

    @Test
    fun `un codice che c'è ma non si legge si riconosce, e dove non c'è non lo inventa`() {
        val rovinato = codici("https://menu.ristorante.it/tavolo/12?lingua=it")
        // Il quarto senza riferimenti, coperto da una mano di grigio.
        for (y in 235 until 330) for (x in 315 until 405) rovinato.punti[y * rovinato.larga + x] = if ((x / 7 + y / 5) % 2 == 0) 30 else 210.toByte()
        // La foto della fotocamera di un telefono ha undici o dodici milioni di punti.
        for ((nome, luce) in mapOf("piccolo" to rovinato, "in una foto" to rovinato.grande(6), "in una foto verticale" to rovinato.grande(6).girata())) {
            assertEquals(nome, emptyList<Letto>(), Lettore.aFondo(luce))
            assertTrue(nome, Lettore.ceMaNonSiLegge(luce))
        }
        assertFalse(Lettore.ceMaNonSiLegge(codici()))
        val scritte = codici().also { l -> for (y in 0 until 480) for (x in 0 until 640) if (y / 9 % 2 == 0 && (x * 7919 + y / 9 * 104729) / 13 % 3 == 0) l.punti[y * 640 + x] = 40 }
        assertFalse(Lettore.ceMaNonSiLegge(scritte))
    }

    private fun Luce.coperta(x: ClosedFloatingPointRange<Double>, y: ClosedFloatingPointRange<Double>, quanto: Int) =
        Luce(ByteArray(punti.size) { i -> if (i % larga / larga.toDouble() in x && i / larga / alta.toDouble() in y) quanto.toByte() else punti[i] }, larga, alta)

    /** Foto condivise di 1600×1200, com'è una foto passata da WhatsApp. */
    @Test
    fun `di una foto col codice storto, sfocato o lontano Filo non tace`() {
        val foto = Inquadratura("foto", "https://menu.ristorante.it/tavolo/12?lingua=it", lato = 220.0)
        fun nonTace(nome: String, q: Inquadratura, danno: (Luce) -> Luce = { it }) {
            val esiti = List(4) { i -> danno(q.vista(i, 1600, 1200)).let { l -> Lettore.aFondo(l).onEach { assertEquals(nome, q.testo, it.testo) }.isNotEmpty() || Lettore.ceMaNonSiLegge(l) } }
            assertTrue("$nome: tace in ${esiti.count { !it }} foto su 4", esiti.count { it } >= 3)
        }
        nonTace("di sbieco, con una macchia", foto.copy(piega = 35.0)) { it.coperta(0.43..0.59, 0.41..0.61, 40) }
        nonTace("girato, con un adesivo", foto.copy(gira = 12.0)) { it.coperta(0.5..0.66, 0.5..0.74, 230) }
        nonTace("sfocato", foto.copy(sfocata = 4.0))
        val lontani = List(4) { Lettore.aFondo(foto.copy(lato = 60.0).vista(it, 1600, 1200)).map { l -> l.testo } }
        assertTrue("a occhio è nitido, e si legge: $lontani", lontani.count { it == listOf(foto.testo) } >= 3)
    }
}
