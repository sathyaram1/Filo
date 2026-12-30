package red.filo.app.aree.chiedi

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.chiedi.ServerFinto.Companion.rifiuto
import red.filo.app.aree.ingresso.AreaIngresso
import red.filo.app.aree.ingresso.Attrezzi as AttrezziDelPosto
import red.filo.app.aree.ingresso.Posto
import red.filo.app.aree.ingresso.ServerDeiPosti
import red.filo.app.comune.Cifra
import red.filo.app.comune.Telefono
import red.filo.app.comune.contratti.StatoDelPosto

/** Verifica #3591, giro 2: il posto e le domande montati insieme. Si lancia da `android/app/src/test/kotlin/red/filo/app/aree/chiedi/`. */
@RunWith(AndroidJUnit4::class)
class Giro2VerificaTest {
    private class Tutto(val b: Banco, val posti: ServerDeiPosti, val area: AreaIngresso) {
        val posto get() = b.servizi.aree.accesso as Posto
        suspend fun riga() = area.proposte(b.servizi).single().proposte.first().map { it.testo }
        suspend fun settimana() = area.vociDiPagina(b.servizi).first().valore.first().orEmpty()
        suspend fun inListaPoiDentro() {
            b.chiediEAspetta("a che ora passa l'autobus")
            posti.toccaALui()
            posto.ricontrolla()
            b.aspetta("dentro") { posto.stato.value is StatoDelPosto.Dentro }
        }
    }

    private fun insieme(prima: ServerDeiPosti.() -> Unit, prova: suspend Tutto.() -> Unit) = conBanco {
        val banco = this
        ServerDeiPosti().use { posti ->
            posti.prima()
            val area = AreaIngresso {
                AttrezziDelPosto(
                    posti.indirizzi, posti.http, "1.2.3",
                    object : Cifra {
                        override fun chiudi(testo: String) = "chiusa:" + testo.reversed()
                        override fun apri(chiuso: String) = chiuso.removePrefix("chiusa:").reversed()
                    },
                    rete, davanti,
                    object : Telefono {
                        override suspend fun copiato() = banco.copiato
                        override fun apriPagina(indirizzo: String) = Unit
                        override fun cercaSulWeb(parole: String) = Unit
                        override suspend fun dici(testo: String) = Unit
                    },
                    avvisa = {}, sottofondo = {}, adesso = { ora }, pazienza = 3_000,
                )
            }
            servizi.impostazioni.azzera(CHIAVE)
            inPiu = listOf(area)
            spegni()
            accendi()
            Tutto(this, posti, area).prova()
        }
    }

    @Test
    fun `r1 al 92 per cento una domanda che non ci sta non ferma le altre fino a lunedì`() = insieme(prima = { usato = 0.92 }) {
        b.aspetta("leggera") { posto.stato.value.let { it is StatoDelPosto.Dentro && it.leggera } }
        b.server.poi(rifiuto(402, "billing_error", "This request requires more credits, or fewer max_tokens. You requested up to 32000 tokens, but can only afford 12."))
        b.chiediEAspetta("riassumi questo lungo documento")
        assertTrue(b.sotto()?.testo.orEmpty(), "ho finito" !in b.sotto()?.testo.orEmpty())
        assertTrue(settimana(), settimana().startsWith("Usato il 92%"))
        b.ora += 30 * 60_000
        b.chiediEAspetta("che ore sono")
        assertNotNull("la domanda piccola ha la sua risposta", b.risposta())
    }

    @Test
    fun `r2 letta la risposta chiesta dal filo la riga non annuncia più il posto`() = insieme(prima = { pieno = true }) {
        inListaPoiDentro()
        b.tocca("Chiedi adesso")
        assertNotNull(b.risposta())
        assertEquals(emptyList<String>(), riga())
    }

    @Test
    fun `r2 nemmeno chi scrive una domanda nuova`() = insieme(prima = { pieno = true }) {
        b.aspetta("lista") { posto.stato.value is StatoDelPosto.InLista }
        posti.toccaALui()
        posto.ricontrolla()
        b.aspetta("dentro") { posto.stato.value is StatoDelPosto.Dentro }
        b.chiediEAspetta("quanto dista la luna")
        assertNotNull(b.risposta())
        assertEquals(emptyList<String>(), riga())
    }
}
