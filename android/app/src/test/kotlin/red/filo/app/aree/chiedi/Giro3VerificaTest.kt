package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.finti.AccessoFinto.Companion.FRA_POCO
import red.filo.app.finti.AccessoFinto.Companion.GRANDE

/** Esplorazione: la voce di main e il posto del lavoro, insieme. */
@RunWith(AndroidJUnit4::class)
class Giro3VerificaTest {
    private val dentro = StatoDelPosto.Dentro(leggera = false, riparte = FRA_POCO)

    @Test
    fun `una domanda a voce di due ore fa parte col posto e con la sua ora`() = conBanco {
        colPosto(dentro)
        val prima = ora - 2 * 3_600_000L
        val id = domande.manda(Bozza.Contenuto("a che ora chiude il bar", aVoce = true), prima)
        fermo()
        assertEquals(prima, filo().first { it.id == id }.quando)
        assertEquals("Va bene.", risposta())
        println("CORPO " + server.dalPosto.single())
        assertEquals(GRANDE.id, server.dalPosto.single().getString("model"))
        assertEquals(0, server.richieste.size)
        assertTrue("8" in server.dalPosto.single().toString())
    }

    @Test
    fun `a voce mentre si e in lista resta, e col tocco parte ancora a voce e con la sua ora`() = conBanco {
        val posto = colPosto(StatoDelPosto.InLista(3))
        val prima = ora - 3_600_000L
        domande.manda(Bozza.Contenuto("quanto dista il mare", aVoce = true), prima)
        fermo()
        val riga = aperte().single()
        assertEquals(prima, riga.scritta)
        assertTrue(Dati.di(riga).aVoce)
        posto.stato.value = dentro
        fermo()
        assertEquals(0, server.dalPosto.size)
        tocca("Chiedi adesso")
        assertEquals("Va bene.", risposta())
        assertEquals(1, cose().count { it is CosaNelFilo.Domanda })
    }
}
