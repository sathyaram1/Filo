package red.filo.app.aree.filtro

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.FiloApp
import red.filo.app.aree.ascolto.Arrivata
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.ascolto.Registro
import red.filo.app.aree.ascolto.inizio
import red.filo.app.aree.diventarecasa.DiventareCasa
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

@RunWith(AndroidJUnit4::class)
class EsploraRiallineoTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()

    @Test
    fun `la media si aggiorna da sola col solo permesso`() = runBlocking {
        val servizi = ServiziFinti(app, listOf(Ascolto, Filtro))
        var ora = LocalDate.of(2026, 3, 11).inizio() + 9 * 3_600_000L
        val registro = Registro(servizi, { ora }, { null }, { 0L })
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.NEGATO
        assertFalse(registro.attivo())
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        assertTrue("basta il permesso", registro.attivo())
        registro.aggancia(emptyList()); registro.finito()
        assertNull(registro.media.first())
        var n = 0
        suspend fun arrivano(quante: Int) { repeat(quante) { val a = Arrivata("k${n++}", "finta.negozio", "Negozio Finto", canale = "G", titolo = "Avviso", testo = "numero $n", quando = ora, suonata = true); registro.arriva(null, 20, true) { a } }; registro.finito() }
        arrivano(3)
        assertNull(registro.media.first())
        ora += 86_400_000L; arrivano(40)
        ora += 86_400_000L; arrivano(1)
        assertEquals(40 to 1, withTimeout(5_000) { registro.media.first { it != null } })
        assertEquals(40, registro.alGiorno.first())
        servizi.chiudi()
    }

    @Test
    fun `le voci della pagina`() = runBlocking {
        val servizi = ServiziFinti(app, listOf(Ascolto, Filtro, DiventareCasa))
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        for (v in servizi.aree.vociDiPagina) println("VOCE ${v.testo} = ${v.valore?.first()} :: ${v.spiegazione}")
        assertTrue(servizi.aree.vociDiPagina.any { it.testo == Filtro.TITOLO })
        assertTrue(servizi.aree.vociDiPagina.none { "registro soltanto" in it.testo || it.testo == "Notifiche nel filo" })
        servizi.chiudi()
    }
}
