package red.filo.app.aree.condividere

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

@RunWith(AndroidJUnit4::class)
class Giro1RimettiTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val ambito = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val servizi = ServiziFinti(app, ambito = ambito)
    private val argomenti = ArgomentiVeri(servizi)
    private val nelFilo get() = ((servizi.filo as FiloFinto).cose.single() as CosaNelFilo.Domanda).allegati

    @After
    fun spegni() = ambito.cancel()

    private fun aspetta(quanti: Int) = runBlocking { withTimeout(10_000) { while (nelFilo.size != quanti) delay(10) } }
    private fun togli(quale: Allegato) = argomenti.voci(quale).single { it.testo == "Togli dal filo" }.alTocco()

    @Test
    fun `r6 Rimetti riporta solo la cosa toccata`() {
        val prima = Allegato.Testo("la ricetta della torta")
        val seconda = Allegato.Testo("il numero di conto")
        runBlocking { servizi.filo.aggiungi(CosaNelFilo.Domanda("che ne dici?", listOf(prima, seconda))) }
        togli(prima)
        aspetta(1)
        togli(seconda)
        aspetta(0)
        argomenti.rimetti(prima)
        runBlocking { withTimeout(10_000) { while (nelFilo.isEmpty()) delay(10) } }
        assertEquals(listOf<Allegato>(prima), nelFilo)
    }
}
