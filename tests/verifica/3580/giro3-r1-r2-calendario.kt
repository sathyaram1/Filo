package red.filo.app.aree.impegni

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.dichiarazione

/**
 * Verifica #3580, dopo il riallineamento: rosse finché il rilievo col loro numero non è corretto. Per lanciarle si copia fra le
 * prove dell'area impegni, col nome Giro3Test.kt. La r2 è rossa solo con -PfiloEdizione=play.
 */
@RunWith(AndroidJUnit4::class)
class Giro3Test : ConUnTelefono() {
    @Test
    fun `r1 prima di leggere il calendario Filo dice cosa legge, perché e dove va`() =
        assertNotNull("il calendario si chiede senza dichiararlo", Permesso.CALENDARIO.dichiarazione)

    @Test
    fun `r2 nessuna azione manda a un'altra che in questa edizione non c'è`() {
        val azioni = Impegni.azioni((app as FiloApp).servizi)
        if (azioni.none { it.nome == "leggi_calendario" }) assertEquals(emptyList<String>(), azioni.filter { "leggi_calendario" in it.descrizione }.map { it.nome })
    }
}
