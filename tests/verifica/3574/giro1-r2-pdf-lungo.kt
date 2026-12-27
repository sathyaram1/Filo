package red.filo.app.aree.condividere

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.LimitiDelModello

class Giro1MisureTest {
    /**
     * La guida ai PDF di Claude: ogni pagina costa da 1.500 a 3.000 token di testo, più fino a 1.568 della sua immagine. Qui
     * si conta il minimo del testo e l'immagine di un A4, dentro la finestra da un milione.
     */
    @Test
    fun `r2 le pagine che Filo dice di leggere in una volta stanno davvero nel modello`() {
        val perVolta = pagineAllaVolta(Allegato.File("file:///x", "manuale.pdf", PDF, 12_000_000, 900), LimitiDelModello())
        assertTrue("$perVolta pagine per volta sono almeno ${perVolta * 3_000L} token", perVolta * 3_000L <= 1_000_000)
    }

    /** Un DNG e un TIFF cominciano così, e «Condividi» offre Filo per ogni `image/…`. */
    @Test
    fun `r5 di una foto per cui Filo si offre non dice che non la sa leggere`() {
        val dng = byteArrayOf(0x49, 0x49, 0x2A, 0, 8, 0, 0, 0) + ByteArray(200)
        assertEquals(null, riconosci(dng).frase)
    }
}
