package red.filo.app.aree.casa

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.FonteDiProposte
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.Proposta.Ordine
import red.filo.app.comune.contratti.Proposta.Passo
import red.filo.app.comune.contratti.RIMETTI
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

private const val ORA = 1_000_000_000L

private fun proposta(chiave: String, ordine: Ordine, tipo: String = chiave, scade: Long? = null, passo: Passo? = null) =
    Proposta(chiave, tipo, "Testo di $chiave", "Perché $chiave", ordine, scade, passo) {}

@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class LaRigaTest {
    private val problema = proposta("crediti", Ordine.FILO_NON_RISPONDE)
    private val tardi = proposta("ritiro", Ordine.SCADE, tipo = "promemoria", scade = ORA + 5_000)
    private val presto = proposta("mappe", Ordine.SCADE, tipo = "strada", scade = ORA + 1_000)
    private val perTe = proposta("per_te", Ordine.PER_TE)
    private val uso = proposta("uso", Ordine.PRIMO_AVVIO, passo = Passo.USO_DELLE_APP)
    private val chiave = proposta("chiave", Ordine.PRIMO_AVVIO, passo = Passo.CHIAVE)

    private fun no(p: Proposta, quando: Long = ORA) = RigaScelta(quando = quando, dove = RigaScelta.Dove.RIGA, scelta = RigaScelta.Gesto.RIFIUTATA, cosa = p.chiave, tipo = p.tipo)

    @Test
    fun `una cosa per volta, nell'ordine della pagina, e una scaduta non si dice più`() {
        val tutte = mutableListOf(uso, perTe, tardi, chiave, problema, presto)
        val dette = generateSequence { daDire(tutte, emptyList(), emptySet(), ORA)?.also { tutte -= it } }.toList()
        assertEquals(listOf(problema, presto, tardi, perTe, chiave, uso), dette)
        assertEquals(tardi, daDire(listOf(presto, tardi), emptyList(), emptySet(), ORA + 1_000))
        assertNull(daDire(listOf(presto, tardi), emptyList(), emptySet(), ORA + 5_000))
    }

    @Test
    fun `mandata via non torna, un passo del primo avvio torna dopo una settimana, un problema se succede di nuovo`() {
        assertEquals(perTe, daDire(listOf(tardi, perTe), listOf(no(tardi)), emptySet(), ORA))
        assertEquals("l'altro passo resta", chiave, daDire(listOf(uso, chiave), listOf(no(uso)), emptySet(), ORA))
        assertNull(daDire(listOf(uso), listOf(no(uso)), emptySet(), ORA + 6 * GIORNO))
        assertEquals(uso, daDire(listOf(uso), listOf(no(uso)), emptySet(), ORA + 8 * GIORNO))
        assertNull(daDire(listOf(uso), listOf(no(uso), no(uso)), emptySet(), ORA + 80 * GIORNO))
        assertNull(daDire(listOf(problema), listOf(no(problema)), emptySet(), ORA + 80 * GIORNO))
        assertEquals(problema, daDire(listOf(problema), listOf(no(problema)), setOf(problema.chiave), ORA))
    }

    private val dette = MutableStateFlow(emptyList<Proposta>())
    private val area = object : Area {
        override val nome = "finta"
        override fun proposte(servizi: Servizi) = listOf(object : FonteDiProposte { override val proposte = dette })
        override fun azioni(servizi: Servizi) = listOf(ProposteSpente(servizi))
    }

    @Test
    fun `al secondo no dello stesso tipo smette, lo scrive nel filo, e Rimetti le fa tornare`() = runBlocking {
        val contesto = ApplicationProvider.getApplicationContext<Context>()
        val servizi = ServiziFinti(contesto, listOf(area))
        val riga = LaRiga(servizi, contesto.getSharedPreferences("casa", Context.MODE_PRIVATE)) { ORA }
        suspend fun aspetta(testo: String?) = withTimeout(5.seconds) { riga.riga.first { it?.testo == testo } }

        dette.value = listOf(proposta("ritiro 1", Ordine.PER_TE, tipo = "promemoria"), proposta("ritiro 2", Ordine.PER_TE, tipo = "promemoria"), proposta("ritiro 3", Ordine.PER_TE, tipo = "promemoria"))
        riga.mandaVia(aspetta("Testo di ritiro 1")!!)
        assertEquals("un no solo non spegne niente", emptyList<CosaNelFilo>(), servizi.filo.flusso(5).first())
        riga.mandaVia(aspetta("Testo di ritiro 2")!!)
        aspetta(null)
        val nota = servizi.filo.flusso(5).first().single()
        assertEquals(RIMETTI, (nota.cosa as CosaNelFilo.Azione).disfa?.parola)
        assertEquals(EsitoAnnulla.ANNULLATA, servizi.filo.annulla(nota.id))
        aspetta("Testo di ritiro 1")
        Unit
    }

    @Test
    fun `un no a cui pensa la proposta non si conta, e un aggiornamento passa dopo ciò che è per te`() = runBlocking {
        val servizi = ServiziFinti(ApplicationProvider.getApplicationContext(), listOf(area))
        val riga = LaRiga(servizi, servizi.contesto.getSharedPreferences("casa", Context.MODE_PRIVATE)) { ORA }
        var detti = 0
        val nuova = proposta("versione", Ordine.AGGIORNAMENTO)
        val permesso = proposta("permesso", Ordine.AGGIORNAMENTO).copy(alVia = { detti++ })
        dette.value = listOf(uso, nuova, perTe)
        assertEquals(listOf(perTe, nuova, uso), listOf(uso, nuova, perTe).perLaRiga(ORA))

        riga.mandaVia(NellaRiga(permesso.testo, permesso))
        assertEquals(1, detti)
        assertEquals(emptyList<RigaScelta>(), servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first())
        riga.mandaVia(NellaRiga(nuova.testo, nuova))
        assertEquals(listOf("versione"), servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first().map { it.cosa })
    }
}
