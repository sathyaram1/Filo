package red.filo.app.aree.qr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Una foto condivisa con dentro un QR rovinato: si guarda e si riconosce che c'è, a ogni grandezza. Sulla JVM una foto non si
 * apre, quindi si parte da dove le foto arrivano al lettore: se qui si interrompe, la riga «C'è un QR ma non riesco a
 * leggerlo» non compare.
 */
class Giro1R1 {
    /** Lo stesso codice rovinato di `LettoreTest`, ingrandito: a sei volte è una foto da undici milioni di punti, 3840×2880. */
    private fun rovinato(volte: Int): Luce {
        val piccolo = codici("https://menu.ristorante.it/tavolo/12?lingua=it")
        for (y in 235 until 330) for (x in 315 until 405) piccolo.punti[y * piccolo.larga + x] = if ((x / 7 + y / 5) % 2 == 0) 30 else 210.toByte()
        val larga = piccolo.larga * volte
        return Luce(ByteArray(larga * piccolo.alta * volte) { i -> piccolo.punti[i / larga / volte * piccolo.larga + i % larga / volte] }, larga, piccolo.alta * volte)
    }

    private fun guarda(foto: Luce) {
        assertEquals("non si legge", emptyList<Letto>(), Lettore.aFondo(foto))
        assertTrue("ma si vede che c'è", Lettore.ceMaNonSiLegge(foto))
    }

    @Test
    fun `r1 una foto da tre milioni di punti`() = guarda(rovinato(3))

    @Test
    fun `r1 una foto grande come quelle della fotocamera del telefono`() = guarda(rovinato(6))

    @Test
    fun `r1 e la stessa in verticale`() = guarda(rovinato(6).let { l -> Luce(ByteArray(l.punti.size) { i -> l.punti[i % l.alta * l.larga + i / l.alta] }, l.alta, l.larga) })
}
