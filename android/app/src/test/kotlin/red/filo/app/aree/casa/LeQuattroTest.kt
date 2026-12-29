package red.filo.app.aree.casa

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.archivio.QuanteGiuste
import red.filo.app.comune.contratti.AppInstallata
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.AppFinte
import red.filo.app.finti.ServiziFinti

/**
 * Le quattro app dentro un telefono finto: l'ora, lo schermo e ciò che Android ricorda li decide la prova. Senza le aree vere:
 * la loro casa scriverebbe negli stessi ricordi.
 */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class LeQuattroTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val ricordo = contesto.getSharedPreferences("casa", Context.MODE_PRIVATE)
    private var ora = alle(14, 23)
    private var acceso = true
    private var passaggi = dueSettimane().map { Passaggio(it.pacchetto, Passaggio.Tipo.DAVANTI, it.quando) }

    private val telefono = AppFinte(TutteFinte)
    private val servizi = ServiziFinti(contesto, app = telefono).also { it.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO }
    private val uso = Uso(servizi, { da, a -> passaggi.filter { it.quando in da..a } }, ricordo) { ora }
    private var sonno = 0L
    private fun leQuattro(servizi: ServiziFinti = this.servizi) = LeQuattro(servizi, uso, ricordo, { acceso }, { ora }, { ROMA }, { sonno })
    private val quattro = leQuattro()

    private fun spegni() = runBlocking {
        acceso = false
        quattro.schermoSpento()
        quattro.prepara()
    }

    private fun riaccendi(quando: Long) {
        ora = quando
        acceso = true
        quattro.casaComparsa()
    }

    private val adesso: List<AppInstallata?> get() = quattro.appAdesso()

    @Test
    fun `cambiano solo a schermo spento, e chi riaccende la mattina trova quelle della mattina`() = runBlocking {
        // La casa del telefono riceve sempre l'avviso che lo schermo si spegne: se non è arrivato, è rimasto acceso.
        servizi.permessi.stati[Permesso.CASA] = StatoPermesso.DATO
        quattro.avvia()
        quattro.casaComparsa()
        val sera = adesso
        assertEquals(DiSera.toSet(), sera.toSet())

        // La casa ricompare la mattina dopo, ma lo schermo non si è mai spento.
        ora = alle(15, 1)
        quattro.casaComparsa()
        ora = alle(15, 8)
        quattro.prepara()
        quattro.siAccende()
        assertEquals("a schermo acceso", sera, adesso)

        ora = alle(15, 23)
        spegni()
        riaccendi(alle(16, 8, 5))
        assertEquals(DiMattina.toSet(), adesso.toSet())
    }

    @Test
    fun `dato il permesso dell'uso, tornando in casa ci sono già quelle giuste`() = runBlocking {
        servizi.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.NEGATO
        val casa = StatoDellaCasa(servizi, { da, a -> passaggi.filter { it.quando in da..a } }, { true }) { ora }
        casa.quattro.avvia()
        casa.comparsa()
        val prima = casa.quattro.appAdesso()
        assertTrue(prima.toSet() != DiSera.toSet())
        servizi.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.DATO
        casa.comparsa()
        val fine = System.currentTimeMillis() + 10_000
        while (casa.quattro.appAdesso() == prima && System.currentTimeMillis() < fine) Thread.sleep(20)
        assertEquals(DiSera.toSet(), casa.quattro.appAdesso().toSet())
    }

    /** Finché non è la casa del telefono, in disparte Filo non riceve l'avviso dello spegnimento. */
    @Test
    fun `anche senza l'avviso dello spegnimento, la mattina dopo ci sono quelle della mattina`() = runBlocking {
        quattro.avvia()
        quattro.casaComparsa()
        val sera = adesso
        ora = alle(15, 1)
        quattro.casaComparsa()
        assertEquals("due ore dopo, e il telefono non ha mai dormito", sera, adesso)

        ora = alle(15, 8, 5)
        quattro.casaComparsa()
        assertEquals("in carica, senza dormire", DiMattina.toSet(), adesso.toSet())

        quattro.prepara()
        ora = alle(15, 16)
        quattro.casaComparsa()
        quattro.prepara()
        ora = alle(15, 18, 45)
        quattro.casaComparsa()
        assertEquals("nemmeno tre ore, e sempre sveglio", DiMattina.toSet(), adesso.toSet())
        sonno += 600_000
        quattro.casaComparsa()
        assertEquals("ha dormito dieci minuti", DiSera.toSet(), adesso.toSet())
    }

    @Test
    fun `un'app tolta lascia il suo posto vuoto e le altre dove sono, fino al prossimo spegnimento`() = runBlocking {
        quattro.avvia()
        quattro.casaComparsa()
        val prima = adesso
        telefono.tutte.value = TutteFinte - prima[1]!!
        assertEquals(prima.mapIndexed { i, app -> app.takeIf { i != 1 } }, adesso)
        spegni()
        riaccendi(alle(15, 0))
        assertEquals(listOf(prima[0], prima[2], prima[3]), listOf(adesso[0], adesso[2], adesso[3]))
        assertNotNull(adesso[1])
    }

    @Test
    fun `tenuta qui resta, scambiata si blocca con l'altra, e Rimetti riporta tutto com'era`() = runBlocking {
        quattro.avvia()
        quattro.casaComparsa()
        val prima = adesso
        val scambio = quattro.tieni(prima[0]!!, 2)!!
        assertEquals(listOf(prima[2], prima[1], prima[0], prima[3]), adesso)
        assertEquals(mapOf(2 to prima[0]!!.chiave, 0 to prima[2]!!.chiave), quattro.bloccate.first())

        // La mattina ne vorrebbe altre quattro: le due ferme restano.
        spegni()
        riaccendi(alle(15, 8))
        assertEquals(listOf(prima[2], prima[0]), listOf(adesso[0], adesso[2]))
        assertTrue(adesso[1] in DiMattina && adesso[3] in DiMattina)

        assertTrue(quattro.annulla(scambio.ricevuta))
        assertEquals(emptyMap<Int, String>(), quattro.bloccate.first())
        assertEquals(listOf(prima[0], prima[2]), listOf(adesso[0], adesso[2]))
    }

    @Test
    fun `non metterla qui la toglie subito e per sempre, le altre restano, e Rimetti la riporta`() = runBlocking {
        quattro.avvia()
        quattro.casaComparsa()
        val prima = adesso
        val fatto = quattro.escludi(prima[3]!!)
        assertEquals(prima.take(3), adesso.take(3))
        assertTrue("il posto si riempie", adesso[3] != null && adesso[3] != prima[3])
        spegni()
        riaccendi(alle(15, 22))
        assertTrue(prima[3] !in adesso)
        assertTrue(quattro.annulla(fatto.ricevuta))
        assertEquals(prima[3], adesso[3])
        assertEquals(emptySet<String>(), quattro.escluse.first())
    }

    @Test
    fun `con quattro ferme un'altra entra solo dove la si lascia`() = runBlocking {
        quattro.avvia()
        quattro.casaComparsa()
        adesso.forEachIndexed { i, app -> quattro.tieni(app!!, i) }
        assertNull(quattro.tieni(Musica))
        assertNotNull(quattro.tieni(Musica, 1))
        assertEquals(Musica, adesso[1])
        assertEquals(4, quattro.bloccate.first().size)

        // Una che non c'è più non tiene il posto: ci entra un'altra, e «Rimetti» lo lascia vuoto com'era.
        telefono.tutte.value = TutteFinte - Musica
        assertEquals(setOf(0, 2, 3), quattro.bloccate.first().keys)
        val nuova = TutteFinte.first { it != Musica && it !in adesso }
        val fatto = quattro.tieni(nuova)
        assertEquals(nuova, adesso[1])
        assertTrue(quattro.annulla(fatto!!.ricevuta))
        assertEquals(setOf(0, 2, 3), quattro.bloccate.first().keys)
    }

    @Test
    fun `dopo un riavvio ci sono subito quelle di prima, anche se Android non ha ancora elencato le app`() = runBlocking {
        quattro.avvia()
        quattro.casaComparsa()
        assertEquals(adesso, leQuattro(ServiziFinti(contesto, app = AppFinte(null))).appAdesso())
    }

    @Test
    fun `si conta la prima app aperta dopo la casa, da Filo o da fuori, e senza permesso solo quelle da Filo`() = runBlocking {
        quattro.avvia()
        val inCasa = DiSera.first()
        fun conto() = runBlocking { uso.quanteGiuste().first() }
        assertEquals("–", conto().inBreve(ROMA))

        quattro.casaComparsa()
        uso.apertaDaFilo(inCasa)
        // Android conserva anche quella, un istante dopo: è la stessa apertura.
        passaggi = passaggi + Passaggio(inCasa.pacchetto, Passaggio.Tipo.DAVANTI, ora + 300)
        ora = alle(14, 23, 10)
        quattro.casaComparsa()
        val ottava = DiMattina.first()
        passaggi = passaggi + Passaggio(ottava.pacchetto, Passaggio.Tipo.DAVANTI, ora + 1_000) + Passaggio(Musica.pacchetto, Passaggio.Tipo.DAVANTI, ora + 60_000)
        ora = alle(14, 23, 20)
        uso.aggiorna(TutteFinte)
        assertEquals(QuanteGiuste(aperture = 2,quattro = 1, otto = 2, da = alle(14, 23)), conto())
        assertEquals("50 su 100, con otto 100. 2 aperture dal 14 dicembre", conto().inBreve(ROMA))

        servizi.permessi.stati[Permesso.USO_DELLE_APP] = StatoPermesso.NEGATO
        assertEquals(1, conto().aperture)
        assertEquals("ciò che si era letto non si usa più", listOf(inCasa.chiaveUso), uso.righe(0).map { it.pacchetto })
    }

    @Test
    fun `tornare in un'app da una finestra di Android, o girarci dentro, non è aprirla di nuovo`() {
        fun davanti(p: String, quando: Long) = Passaggio(p, Passaggio.Tipo.DAVANTI, quando)
        val lette = aperture(
            listOf(
                davanti("posta", 1_000), davanti("permessi", 2_000), davanti("posta", 3_000), Passaggio("posta", Passaggio.Tipo.VIA, 9_000),
                davanti("casa", 10_000), davanti("posta", 11_000),
                Passaggio("android", Passaggio.Tipo.SCHERMO_SPENTO, 20_000), davanti("posta", 30_000), davanti("mappe", 31_000),
            ),
            conIcona = setOf("posta", "mappe"), case = setOf("casa"),
        )
        assertEquals(listOf("posta" to 1_000L, "posta" to 11_000L, "posta" to 30_000L, "mappe" to 31_000L), lette.map { it.pacchetto to it.quando })
        assertEquals(8_000L, lette.first().durata)
        assertEquals("posta", lette.last().prima)
    }
}
