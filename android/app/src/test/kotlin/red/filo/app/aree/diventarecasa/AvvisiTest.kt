package red.filo.app.aree.diventarecasa

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.aree.casa.Casa
import red.filo.app.comune.Area
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.PassoDiAvvio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** Al posto dell'area che chiede la chiave. */
private object AreaConLaChiave : Area {
    override val nome = "chiave_di_prova"
    val data = MutableStateFlow(false)
    override fun vociDiPagina(servizi: Servizi) = listOf(
        VoceDiPagina(VoceDiPagina.Posto.MODELLO, "Chiave", "Serve per rispondere", passo = PassoDiAvvio(PassoDiAvvio.Quale.CHIAVE, flowOf("Incolla la chiave di Filo"), data, "Fatto: la chiave va") { data.value = true }) {},
    )
}

/** Ciò che la riga dice al primo avvio e quando qualcosa si è rotto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class AvvisiTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = ServiziFinti(app, listOf(DiventareCasa, AreaConLaChiave))
    private val guarda = CoroutineScope(Dispatchers.Default + Job())
    private val riga = MutableStateFlow<List<Proposta>?>(null)

    private fun apri() { guarda.launch { Avvisi(servizi).proposte.collect { riga.value = it } } }

    @After
    fun chiudi() {
        guarda.cancel()
        AreaConLaChiave.data.value = false
    }

    private fun aspetta(cosa: String, vale: (List<Proposta>) -> Boolean) = runBlocking {
        checkNotNull(withTimeoutOrNull(10_000) { riga.first { it != null && vale(it) } }) { "$cosa: la riga dice ${riga.value?.map { it.testo }}" }
    }
    private fun dice(testo: String) = aspetta(testo) { p -> p.singleOrNull()?.testo == testo }!!.single()
    private fun tace() = aspetta("silenzio") { it.isEmpty() }
    private fun tocca(proposta: Proposta) = runBlocking { proposta.alTocco() }
    private fun mandaVia(proposta: Proposta) = runBlocking {
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = 1, dove = RigaScelta.Dove.RIGA, scelta = RigaScelta.Gesto.RIFIUTATA, cosa = proposta.chiave, tipo = proposta.tipo))
    }

    @Test
    fun `i quattro passi nell'ordine, uno per volta, ognuno confermato`() {
        apri()
        tocca(dice("Incolla la chiave di Filo"))
        dice("Fatto: la chiave va")
        tocca(dice(Permesso.USO_DELLE_APP.motivo))
        assertEquals("prima si dice cosa toccare", emptyList<Permesso>(), servizi.permessi.chiesti)
        tocca(dice("${Permesso.USO_DELLE_APP.guida} · Apri"))
        dice("Fatto: ora vedo quali app usi")
        tocca(dice(Permesso.NOTIFICHE.motivo))
        tocca(dice("${Permesso.NOTIFICHE.guida} · Apri"))
        dice("Fatto: ora vedo le notifiche")
        tocca(dice(Permesso.CASA.motivo))
        dice("Fatto: il tasto casa ora porta qui")
        tace()
        assertEquals(listOf(Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.CASA), servizi.permessi.chiesti)
    }

    @Test
    fun `con la casa vera l'uso delle app si chiede una volta sola`() = runBlocking {
        val insieme = ServiziFinti(app, listOf(Casa, DiventareCasa))
        val dette = insieme.aree.proposte.flatMap { it.proposte.first() }
        assertEquals(listOf(Permesso.USO_DELLE_APP.motivo), dette.map { it.testo })
    }

    @Test
    fun `un passo mandato via non torna, il successivo aspetta il ritorno in casa, e si salta ciò che è già dato`() {
        servizi.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO
        apri()
        mandaVia(dice("Incolla la chiave di Filo"))
        tace()
        servizi.navigazione.allaBase()
        mandaVia(dice(Permesso.NOTIFICHE.motivo))
        tace()
        Ritorni.segna()
        dice(Permesso.CASA.motivo)
        val trovate = servizi.aree.vociDiPagina.map { it.testo }
        assertTrue("$trovate", trovate.containsAll(listOf("Chiave", "Legge le notifiche")))
    }

    @Test
    fun `chi toglie un permesso lo sente una volta, chi cambia casa mai`() {
        AreaConLaChiave.data.value = true
        for (dato in listOf(Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.CASA)) servizi.permessi.stati[dato] = StatoPermesso.DATO
        apri()
        tace()
        servizi.permessi.stati -= listOf(Permesso.NOTIFICHE, Permesso.CASA)
        Ritorni.segna()
        mandaVia(dice("Non vedo più le notifiche · Riattiva"))
        tace()
        Ritorni.segna()
        tace()
    }

    @Test
    fun `le ore in cui il telefono ha chiuso Filo vanno nella riga e nel filo, e un riavvio non conta`() = runBlocking {
        AreaConLaChiave.data.value = true
        for (dato in listOf(Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.CASA)) servizi.permessi.stati[dato] = StatoPermesso.DATO
        val minuto = 60_000L
        var ora = Segno(1_767_000_000_000, 100 * minuto, 7)
        fun passano(minuti: Long, avvio: Int = ora.avvio) { ora = Segno(ora.quando + minuti * minuto, ora.acceso + minuti * minuto, avvio) }
        suspend fun riparte(uscita: Uscita?) = Battito(servizi, { ora }, { uscita }).let { battito ->
            withTimeoutOrNull(200) { battito.batti() }
            battito.buco()
        }

        assertNull("il primo avvio", riparte(null))
        passano(200, avvio = 8)
        assertNull("il telefono era spento", riparte(null))
        passano(200)
        assertNull("Filo si era rotto, o l'ha chiuso l'utente", riparte(Uscita(ora.quando - 100 * minuto, perColpaSua = false)))
        passano(230)
        val buco = riparte(Uscita(ora.quando - 220 * minuto, perColpaSua = true))!!
        assertEquals(220 * minuto, buco.a - buco.da)
        passano(60)
        val intero = riparte(Uscita(ora.quando - 30 * minuto, perColpaSua = true))!!
        assertEquals("la stessa notte è un buco solo", buco.da to ora.quando, intero.da to intero.a)

        val note = servizi.filo.flusso().first().map { it.cosa }.filterIsInstance<CosaNelFilo.Nota>()
        assertEquals(1, note.size)
        assertTrue(note.single().testo, note.single().testo.contains(intero.ore()))
        apri()
        mandaVia(dice("Il telefono mi ha chiuso ${intero.ore()} · Evita"))
        tace()
        Unit
    }
}
