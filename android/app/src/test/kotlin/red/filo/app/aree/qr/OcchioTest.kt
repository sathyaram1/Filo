package red.filo.app.aree.qr

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlinx.coroutines.cancel
import org.robolectric.Robolectric
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaCodice.Da
import red.filo.app.comune.archivio.RigaCodice.Fatto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.perLaRiga
import red.filo.app.finti.ServiziFinti

private const val MENU = "https://menu.ristorante.it/12"
private const val WIFI = "WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;"
private const val TOLTO = "Non posso più leggere i QR · Riattiva"

/** Dal gesto di chi inquadra alla riga, con una fotocamera e dei sensori inventati. Il tempo è quello vero. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class OcchioTest {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini()
    private val servizi = ServiziFinti(app, listOf(Qr))
    private val fotocamera = FotocameraFinta()
    private val corpo = CorpoFinto()
    private val sguardo = Sguardo()

    /** Quanto è passato in più, per non aspettare dieci minuti. */
    @Volatile private var avanti = 0L
    private val adesso = { System.currentTimeMillis() + avanti }
    private val codici = Codici(servizi, Mosse(app, sguardo), adesso)

    @Before
    fun prepara() {
        app.leAppDiTutti()
        servizi.permessi.stati[Permesso.FOTOCAMERA] = StatoPermesso.DATO
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.NEGATO
        sguardo.davanti.value = true
        servizi.ambito.launch { Occhio(servizi, sguardo, codici, fotocamera, corpo, adesso).veglia() }
    }

    @After
    fun spegni() = servizi.ambito.cancel()

    private suspend fun riga(): Proposta? = codici.proposte.first().perLaRiga(adesso()).firstOrNull()
    private suspend fun aspetta(cosa: String, vero: suspend () -> Boolean) {
        withTimeout(10.seconds) { while (!vero()) delay(20) }
        assertTrue(cosa, vero())
    }
    private suspend fun aspettaRiga(testo: String): Proposta {
        aspetta("la riga dice $testo") { riga()?.testo == testo }
        return riga()!!
    }
    private suspend fun inquadra(vararg testi: String) {
        fotocamera.vede = codici(*testi)
        corpo.inquadra()
    }

    @Test
    fun `inquadro, la riga compare, niente si apre da solo, e il tocco apre`() = runBlocking {
        inquadra(MENU)
        val riga = aspettaRiga("Apri menu.ristorante.it")
        assertEquals("il dominio pesa di più", "ristorante.it", riga.evidenza)
        assertFalse("trovato il codice la fotocamera è già spenta", fotocamera.accesa)
        assertNull(shadowOf(app).nextStartedActivity)
        riga.alTocco()
        assertEquals(MENU, shadowOf(app).nextStartedActivity.dataString)
        aspetta("usata, la riga se ne va") { riga() == null }
        val letto = servizi.archivio.codici().ultimi(5).first().single()
        assertEquals(Triple(MENU, Da.FOTOCAMERA, Fatto.APERTO), Triple(letto.testo, letto.da, letto.fatto))
        assertEquals("Codice letto: menu.ristorante.it", (servizi.filo.flusso().first().single().cosa as CosaNelFilo.Gruppo).titolo)
        val giorno = servizi.archivio.codici().giorni().first().single()
        assertEquals(1 to 1, giorno.accensioni to giorno.conQr)
    }

    @Test
    fun `senza un codice si spegne dopo due secondi, e per un po' non riprova`() = runBlocking {
        inquadra()
        aspetta("si accende") { fotocamera.accesa }
        val inizio = System.currentTimeMillis()
        aspetta("si spegne") { !fotocamera.accesa }
        assertTrue("dopo due secondi", System.currentTimeMillis() - inizio < 2_600)
        inquadra(MENU)
        delay(CorpoFinto.UN_GESTO)
        assertEquals("subito dopo no", 1, fotocamera.accensioni.get())
        avanti += 60_000
        inquadra(MENU)
        aspettaRiga("Apri menu.ristorante.it")
        val giorno = servizi.archivio.codici().giorni().first().single()
        assertEquals(2 to 1, giorno.accensioni to giorno.conQr)
    }

    @Test
    fun `chi arriva in casa mentre porta il telefono sul codice lo legge senza rifare il gesto`() = runBlocking {
        sguardo.davanti.value = false
        aspetta("in un'altra app non ascolta") { !corpo.ascoltato }
        fotocamera.vede = codici(MENU)
        corpo.muovi()
        sguardo.davanti.value = true
        aspettaRiga("Apri menu.ristorante.it")
        Unit
    }

    @Test
    fun `chi mira male, corregge e resta puntato è letto appena finisce la pausa`() = runBlocking {
        inquadra()
        aspetta("si accende") { fotocamera.accesa }
        aspetta("a vuoto") { !fotocamera.accesa }
        inquadra(MENU)
        delay(CorpoFinto.UN_GESTO)
        assertNull("la pausa vale", riga())
        avanti += 6_000
        aspettaRiga("Apri menu.ristorante.it")
        Unit
    }

    @Test
    fun `si spegne appena la casa non è più davanti, o qualcuno tocca, scrive o la spegne`() = runBlocking {
        val motivi = listOf<Pair<String, (Boolean) -> Unit>>(
            "un'altra app" to { sguardo.davanti.value = !it },
            "un dito sullo schermo" to { sguardo.dito.value = it },
            "una lettera nella barra" to { servizi.bozza.scrivi(if (it) "c" else "") },
            "un'altra pagina di Filo" to { if (it) servizi.navigazione.apri(Qr.ELENCO) else servizi.navigazione.allaBase() },
            "l'interruttore" to { servizi.impostazioni.scrivi(Qr.INQUADRATI, !it) },
        )
        for ((i, motivo) in motivi.withIndex()) {
            val (nome, ferma) = motivo
            avanti += 1_000_000
            inquadra()
            aspetta("$nome: si accende") { fotocamera.accesa }
            ferma(true)
            val inizio = System.currentTimeMillis()
            aspetta("$nome: si spegne") { !fotocamera.accesa }
            assertTrue("$nome: subito", System.currentTimeMillis() - inizio < 500)
            aspetta("$nome: smette di ascoltare anche i sensori") { !corpo.ascoltato }
            ferma(false)
            aspetta("$nome: anche un'accensione interrotta si conta") { servizi.archivio.codici().giorni().first().sumOf { it.accensioni } == i + 1 }
        }
        avanti += 1_000_000
        corpo.concesso = false
        inquadra(MENU)
        delay(CorpoFinto.UN_GESTO + 700)
        assertEquals("in tasca, o con poca batteria, non si accende", motivi.size, fotocamera.accensioni.get())
    }

    class SopraUnAltraApp : AttivitaPrincipale() {
        override val dentroUnAltraApp get() = true
    }

    @Test
    fun `la casa è davanti solo quando lo è lei, e non quando si condivide da un'altra app`() {
        val casa = Robolectric.buildActivity(AttivitaPrincipale::class.java).get()
        val altra = Robolectric.buildActivity(SopraUnAltraApp::class.java).get()
        sguardo.onActivityResumed(casa)
        assertTrue(sguardo.davanti.value)
        sguardo.onActivityPaused(casa)
        assertFalse(sguardo.davanti.value)
        sguardo.onActivityResumed(altra)
        assertFalse(sguardo.davanti.value)
    }

    @Test
    fun `il permesso si chiede al primo gesto, e dato quello il codice davanti si legge`() = runBlocking {
        servizi.permessi.stati.remove(Permesso.FOTOCAMERA)
        inquadra(MENU)
        aspetta("la riga lo chiede") { riga()?.testo?.endsWith("· Attiva") == true }
        assertTrue("e dice del pallino verde", "pallino verde" in riga()!!.testo)
        assertEquals(0, fotocamera.accensioni.get())
        riga()!!.alTocco()
        assertEquals(listOf(Permesso.FOTOCAMERA), servizi.permessi.chiesti)
        // La domanda di Android copre la casa per un attimo.
        sguardo.davanti.value = false
        delay(50)
        sguardo.davanti.value = true
        aspettaRiga("Apri menu.ristorante.it")
        Unit
    }

    @Test
    fun `il permesso tolto si dice una volta sola, e si ridice se dato di nuovo lo si toglie ancora`() = runBlocking {
        delay(1_500) // Il tempo di vedere che il permesso c'è.
        suspend fun tolto() {
            servizi.permessi.stati[Permesso.FOTOCAMERA] = StatoPermesso.NEGATO
            inquadra()
            aspettaRiga(TOLTO)
        }
        tolto()
        avanti += 10 * 60_000
        assertNull("scaduta", riga())
        inquadra()
        delay(CorpoFinto.UN_GESTO)
        assertNull("già detto", riga())

        servizi.permessi.stati[Permesso.FOTOCAMERA] = StatoPermesso.DATO
        sguardo.davanti.value = false
        delay(50)
        sguardo.davanti.value = true
        delay(1_500)
        tolto()
    }

    @Test
    fun `due codici vicini, usato il primo resta l'altro, e uno mandato via non torna subito`() = runBlocking {
        inquadra(MENU, WIFI)
        val riga = aspettaRiga("Apri menu.ristorante.it · e un altro")
        assertEquals("Collegati al Wi-Fi Bar Roma", riga.menu!!.voci.first().testo)
        riga.alTocco()
        aspettaRiga("Collegati al Wi-Fi Bar Roma").alVia!!()
        aspetta("via tutti e due") { riga() == null }
        avanti += 60_000
        inquadra(WIFI)
        aspetta("guarda") { fotocamera.accensioni.get() == 2 && !fotocamera.accesa }
        delay(300)
        assertNull("appena mandato via non ricompare", riga())
        avanti += 11 * 60_000
        inquadra(WIFI)
        aspettaRiga("Collegati al Wi-Fi Bar Roma")

        // Ciò che resta scritto: il nome della rete, mai la password.
        val scritto = servizi.archivio.codici().ultimi(10).first().joinToString { it.testo } + servizi.filo.flusso().first()
        assertTrue("Bar Roma" in scritto)
        assertFalse("benvenuti2026" in scritto)
        assertEquals("due volte in un giorno è una riga", 2, servizi.archivio.codici().ultimi(10).first().size)
    }

    @Test
    fun `mandato via il primo, quello accanto si propone anche se si legge un attimo dopo`() = runBlocking {
        codici.arrivano(listOf(MENU), Da.FOTOCAMERA)
        riga()!!.alVia!!()
        // I due passi della fotocamera: al volo si vede solo quello in mezzo, la stessa immagine guardata con calma li dà tutti e due.
        codici.arrivano(listOf(MENU), Da.FOTOCAMERA)
        codici.accanto(listOf(MENU, WIFI))
        assertEquals("Collegati al Wi-Fi Bar Roma", riga()?.testo)
    }

    @Test
    fun `la riga resta quella finché c'è, e dopo due minuti il codice si ritrova nel filo`() = runBlocking {
        inquadra(MENU)
        aspettaRiga("Apri menu.ristorante.it")
        delay(900)
        assertFalse("con una riga in vista non si cerca altro", corpo.ascoltato)
        avanti += 2 * 60_000 + 1
        assertNull(riga())
        assertEquals(1, servizi.archivio.codici().ultimi(5).first().size)
    }

    @Test
    fun `Non guardare più i QR spegne solo la fotocamera, e Rimetti la riaccende`() = runBlocking {
        inquadra(MENU)
        val riga = aspettaRiga("Apri menu.ristorante.it")
        riga.menu!!.voci.single { it.testo == "Non guardare più i QR" }.alTocco()
        aspetta("la riga lo dice") { riga()?.testo == "Non guardo più i QR che inquadri · Rimetti" }
        assertFalse(servizi.impostazioni.leggi(Qr.INQUADRATI))
        assertTrue("le schermate restano", servizi.impostazioni.leggi(Qr.SCHERMATE))
        riga()!!.alTocco()
        assertTrue(servizi.impostazioni.leggi(Qr.INQUADRATI))
        assertEquals("i codici già letti restano", 1, servizi.archivio.codici().ultimi(5).first().size)
    }

    @Test
    fun `togliere dal filo la riga del giorno toglie i suoi codici, e rimetterla li riporta`() = runBlocking {
        servizi.ambito.launch { codici.seguiIlFilo() }
        inquadra(MENU)
        aspettaRiga("Apri menu.ristorante.it")
        val evento = servizi.filo.flusso().first().single()
        servizi.filo.togli(evento.id)
        aspetta("tolti") { servizi.archivio.codici().ultimi(5).first().isEmpty() }
        servizi.filo.rimetti(evento)
        aspetta("tornati") { servizi.archivio.codici().ultimi(5).first().size == 1 }
        val riga = servizi.archivio.codici().ultimi(5).first().single()
        codici.togli(riga)
        aspetta("tolto l'ultimo se ne va anche la riga del giorno") { servizi.filo.flusso().first().isEmpty() }
    }
}
