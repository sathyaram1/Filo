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
}
