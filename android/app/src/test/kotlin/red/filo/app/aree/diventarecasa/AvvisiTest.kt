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
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Area
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.VoceDiPagina
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaScelta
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
        dice("Fatto: ora vedo quali app usi")
        tocca(dice(Permesso.NOTIFICHE.motivo))
        dice("Fatto: ora vedo le notifiche")
        tocca(dice(Permesso.CASA.motivo))
        dice("Fatto: il tasto casa ora porta qui")
        tace()
        assertEquals(listOf(Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.CASA), servizi.permessi.chiesti)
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
    fun `dopo «Non ora» la riga torna com'era, e del blocco di Android si parla solo dopo averci provato`() {
        shadowOf(app.getSystemService(AppOpsManager::class.java)).setMode("android:access_restricted_settings", Process.myUid(), app.packageName, AppOpsManager.MODE_ERRORED)
        AreaConLaChiave.data.value = true
        servizi.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO
        val passo = PassoPermesso(servizi, Permesso.NOTIFICHE)
        fun dopo(risposta: StatoPermesso) = runBlocking {
            servizi.permessi.risposta = risposta
            passo.avanti()
            passo.testo("Proposta").first()
        }
        // Ciò che danno i permessi veri dopo «Non ora».
        assertEquals("Proposta", dopo(StatoPermesso.MAI_CHIESTO))
        assertEquals("Android tiene bloccata questa voce · Sblocca", dopo(StatoPermesso.NEGATO))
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
    fun `le ore in cui il telefono ha chiuso Filo si dicono una volta, la notte intera, e un riavvio non conta`() = runBlocking<Unit> {
        AreaConLaChiave.data.value = true
        for (dato in listOf(Permesso.USO_DELLE_APP, Permesso.NOTIFICHE, Permesso.CASA)) servizi.permessi.stati[dato] = StatoPermesso.DATO
        val adesso = System.currentTimeMillis()
        fun fa(minuti: Long) = adesso - minuti * 60_000
        val ascolto = servizi.archivio.ascolto()
        ascolto.aggiungi(RigaBuco(da = fa(700), a = fa(600), causa = Causa.TELEFONO_SPENTO))
        ascolto.aggiungi(RigaBuco(da = fa(500), a = fa(495), causa = Causa.CHIUSO))
        apri()
        tace()
        ascolto.aggiungi(RigaBuco(da = fa(300), a = fa(240), causa = Causa.CHIUSO))
        ascolto.aggiungi(RigaBuco(da = fa(200), a = fa(120), causa = Causa.CHIUSO))
        mandaVia(dice("Il telefono mi ha chiuso ${Buco(fa(300), fa(120)).ore()} · Evita"))
        tace()
    }
}
