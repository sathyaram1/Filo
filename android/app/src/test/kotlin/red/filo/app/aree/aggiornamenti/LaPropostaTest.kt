package red.filo.app.aree.aggiornamenti

import android.app.Application
import android.content.Intent
import android.content.pm.PackageInstaller
import android.media.AudioManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Proposta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

private const val FIRMA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
private const val PRONTA = "Filo nuovo pronto · Installa"

/** Una versione già scaricata e controllata: quando la riga la propone, e cosa succede dicendo di sì o di no. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class LaPropostaTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = ServiziFinti(app, listOf(Aggiornamenti))
    private val filo = servizi.filo as FiloFinto
    private var installate = 0

    private val motore = File(app.noBackupFilesDir, "aggiornamenti/nuova-5.apk").run {
        parentFile!!.mkdirs()
        writeText("Filo di prova")
        app.getSharedPreferences("aggiornamenti", 0).edit()
            .putString("pronta", Scheda(5, "0.0.5", impronta(), length(), FIRMA, 26, "La riga non si sposta più.").inTesto()).commit()
        Motore(app, "http://localhost:1", Pacchetto(app.packageName, 4, "0.0.4", setOf(FIRMA)), leggi = { Pacchetto(app.packageName, 5, "0.0.5", setOf(FIRMA)) }) {
            servizi.filo.aggiungi(CosaNelFilo.Nota(it))
        }
    }
    private val proposta = LaProposta(servizi, motore, adesso = { 0 }) { installate++ }

    private fun aspetta(cosa: String, vale: (Proposta?) -> Boolean): Proposta? = runBlocking {
        try {
            withTimeout(5.seconds) { proposta.proposte.first { vale(it.singleOrNull()) }.singleOrNull() }
        } catch (e: Exception) {
            throw AssertionError("$cosa: la riga dice «${proposta.proposte.first().singleOrNull()?.testo}»", e)
        }
    }
    private fun siDice(testo: String) = aspetta(testo) { it?.testo == testo }!!
    private fun tace(perche: String) = assertNull(aspetta(perche) { it == null })

    /** Tocca «Non dirmelo più» e aspetta ciò che ne scrive nel filo. */
    private suspend fun Proposta.maiPiu() {
        val prima = filo.eventi.size
        menu!!.voci.single { it.testo == "Non dirmelo più" }.alTocco()
        withTimeout(5.seconds) { filo.flusso(20).first { filo.eventi.size > prima } }
    }

    @Test
    fun `si propone con cosa cambia, e mai durante una risposta, una frase a metà o una chiamata`() = runBlocking {
        assertTrue(siDice(PRONTA).perche.let { "Filo 0.0.5" in it && "La riga non si sposta più." in it && "stessa firma" in it })

        val risposta = filo.aggiungi(CosaNelFilo.Risposta("Sono le", finita = false))
        tace("Filo sta rispondendo")
        filo.aggiorna(risposta.id, CosaNelFilo.Risposta("Sono le dieci", finita = true))
        siDice(PRONTA)
        servizi.bozza.scrivi("faccio tar")
        tace("una frase a metà")
        servizi.bozza.scrivi("")
        siDice(PRONTA)
        val audio = app.getSystemService(AudioManager::class.java)
        audio.mode = AudioManager.MODE_IN_CALL
        tace("una chiamata")
        audio.mode = AudioManager.MODE_NORMAL
        siDice(PRONTA)
        Unit
    }

    @Test
    fun `la prima volta spiega il permesso, un no torna alla proposta, un sì va avanti da solo`() = runBlocking {
        siDice(PRONTA).alTocco()
        val motivo = siDice("$PERCHE_IL_PERMESSO · Apri")
        motivo.alVia!!()
        siDice(PRONTA).alTocco()
        servizi.permessi.risposta = StatoPermesso.NEGATO
        siDice("$PERCHE_IL_PERMESSO · Apri").alTocco()
        assertEquals(0, installate)
        siDice(PRONTA).alTocco()
        servizi.permessi.risposta = StatoPermesso.DATO
        siDice("$PERCHE_IL_PERMESSO · Apri").alTocco()
        assertEquals(1, installate)
        assertFalse(motore.aspettavaIlPermesso())
        siDice(PRONTA).alTocco()
        assertEquals("la seconda volta non si spiega più", 2, installate)
    }

    @Test
    fun `se Android chiude Filo mentre si dà il permesso, al ritorno l'installazione riprende`() = runBlocking {
        motore.aspettaIlPermesso(true)
        assertTrue(motore.aspettavaIlPermesso())
        proposta.riprendi()
        assertEquals("il permesso non c'è", 0, installate)
        motore.aspettaIlPermesso(true)
        servizi.permessi.stati[Permesso.INSTALLARE] = StatoPermesso.DATO
        proposta.riprendi()
        assertEquals(1, installate)
        assertFalse(motore.aspettavaIlPermesso())
    }

    @Test
    fun `«Non dirmelo più» spegne il controllo e si rimette, e «Controlla adesso» ripropone quella mandata via`() = runBlocking {
        assertNull("spinta via, la conta la riga", siDice(PRONTA).alVia)
        siDice(PRONTA).maiPiu()
        tace("spento")
        assertFalse(servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI))
        assertEquals(EsitoAnnulla.ANNULLATA, filo.annulla(filo.eventi.last().id))
        val di = siDice(PRONTA)

        servizi.archivio.scelte().aggiungi(RigaScelta(quando = 0, dove = RigaScelta.Dove.RIGA, scelta = RigaScelta.Gesto.RIFIUTATA, cosa = di.chiave, tipo = di.tipo))
        proposta.tocca()
        assertEquals(emptyList<RigaScelta>(), servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first())
    }

    @Test
    fun `cercata a mano si propone anche con gli automatici spenti, e un no che dura la toglie e si rimette`() = runBlocking {
        Motore.unico = motore
        servizi.impostazioni.scrivi(Aggiornamenti.AUTOMATICI, false)
        tace("spento, e nessuno l'ha cercata")
        motore.chiedi(5)
        siDice(PRONTA).maiPiu()
        tace("mandata via")
        assertEquals(EsitoAnnulla.ANNULLATA, filo.annulla(filo.eventi.last().id))
        siDice(PRONTA)
        assertFalse("gli automatici restano come li aveva", servizi.impostazioni.leggi(Aggiornamenti.AUTOMATICI))
    }

    // ── Con l'installatore di Android ────────────────────────────────────────

    private fun esito(stato: Int, conferma: Intent? = null) {
        EsitoInstallazione { motore }.onReceive(app, Intent(EsitoInstallazione.ESITO).putExtra(PackageInstaller.EXTRA_STATUS, stato).putExtra(Intent.EXTRA_INTENT, conferma))
    }

    @Test
    fun `il file va ad Android, che chiede conferma, e un no lascia tutto com'era`() = runBlocking {
        installa(app, motore)
        assertNotNull(app.packageManager.packageInstaller.mySessions.singleOrNull())
        assertEquals("Preparo l'installazione…", siDice("Preparo l'installazione…").testo)
        esito(PackageInstaller.STATUS_PENDING_USER_ACTION, Intent("conferma.di.android"))
        assertEquals("conferma.di.android", shadowOf(app).nextStartedActivity.action)
        esito(PackageInstaller.STATUS_FAILURE_ABORTED)
        siDice(PRONTA)
        assertEquals(emptyList<CosaNelFilo>(), filo.cose)
    }

    @Test
    fun `se non si installa si dice perché, e si riprova dalla riga`() {
        for ((stato, perche) in listOf(PackageInstaller.STATUS_FAILURE_STORAGE to "non c'è abbastanza spazio", PackageInstaller.STATUS_FAILURE_BLOCKED to "il telefono lo ha bloccato")) {
            assertTrue(motore.preparo())
            esito(stato)
            siDice("Filo 0.0.5 non si è installato: $perche · Riprova")
            assertTrue(motore.toccaInstallare)
        }
        assertTrue(motore.preparo())
        esito(PackageInstaller.STATUS_FAILURE_INVALID)
        tace("il file rovinato non si ripropone")
        val fine = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (filo.cose.size < 3 && System.nanoTime() < fine) Thread.yield()
        assertEquals(3, filo.cose.size)
    }
}
