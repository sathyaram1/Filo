package red.filo.app.aree.ascolto

import android.app.Application
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import red.filo.app.aree.ascolto.Arrivata.Messaggio
import red.filo.app.aree.azioni.installa
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.contratti.EsitoRisposta
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Porta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.Strada
import red.filo.app.comune.servizi
import red.filo.app.finti.ServiziFinti

/** La risposta che esce dalla notifica: a chi, una volta sola, e quando si può dire «mandato». Persone e app sono inventate. */
@RunWith(AndroidJUnit4::class)
class RispostaTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val servizi = ServiziFinti(app).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
    private var ora = 1_800_000_000_000L
    private val registro = Registro(servizi, { ora })

    @Before
    fun aspettaLApp() = runBlocking { Ascolto.registro((app as Context).servizi).finito(); registro.aggancia(emptyList()); registro.finito() }

    @After
    fun chiudi() = servizi.chiudi()

    /** Nell'app nasce solo dal tasto: qui lo si fa a mano. */
    private fun tocco(testo: String) = TestoToccato::class.java.getDeclaredConstructor(String::class.java).run { isAccessible = true; newInstance(testo) }

    private val azione = Notification.Action.Builder(
        null, "Rispondi", PendingIntent.getBroadcast(app, 1, Intent("finta.chat.RISPOSTA").setPackage(app.packageName), PendingIntent.FLAG_MUTABLE),
    ).addRemoteInput(RemoteInput.Builder("testo").build()).build()

    private fun arriva(vararg messaggi: Messaggio, chi: String = "Lia Inventata", risposta: Notification.Action? = azione): RigaNotifica = runBlocking {
        registro.arriva(PendingIntent.getActivity(app, 2, Intent("finta.chat.APRI"), PendingIntent.FLAG_IMMUTABLE), 20, true) {
            Arrivata("k", "finta.chat", "Chat Finta", "Messaggi", chi, titolo = chi, testo = messaggi.last().testo, messaggi = messaggi.toList(), quando = messaggi.maxOf { it.quando }, suonata = true, risposta = risposta)
        }
        registro.finito()
        servizi.archivio.notifiche().pagina(0, 100).last()
    }

    private fun usciti() = shadowOf(app).broadcastIntents.filter { it.action == "finta.chat.RISPOSTA" }.map { RemoteInput.getResultsFromIntent(it)?.getCharSequence("testo")?.toString() }

    @Test
    fun `esce il testo toccato, una volta, e «mandato» si sa solo quando l'app lo mostra`() = runBlocking<Unit> {
        val riga = arriva(Messaggio(ora, "Lia Inventata", "Vieni stasera?"))
        val tocco = tocco("Sì, alle otto")
        val esito = registro.rispondi(riga, tocco) as EsitoRisposta.Affidata
        assertEquals(listOf("Sì, alle otto"), usciti())
        assertEquals("lo stesso tocco non manda due volte", EsitoRisposta.Rifiutata, registro.rispondi(riga, tocco))
        assertEquals(1, usciti().size)
        // Un altro messaggio di lei, o le stesse parole scritte da lei, non provano niente.
        arriva(Messaggio(ora, "Lia Inventata", "Vieni stasera?"), Messaggio(ora + 1, "Lia Inventata", "Sì, alle otto"))
        assertFalse(esito.conferma.isCompleted)
        arriva(Messaggio(ora, "Lia Inventata", "Vieni stasera?"), Messaggio(ora + 2, null, "Sì, alle otto"))
        assertTrue(esito.conferma.isCompleted)
    }

    @Test
    fun `chi ha avuto risposta dalla tendina non aspetta più, e chi scrive dopo sì`() {
        val domanda = Messaggio(ora, "Lia Inventata", "Vieni stasera?")
        val risposta = Messaggio(ora + 2, null, "Sì, alle otto")
        arriva(domanda)
        arriva(domanda, risposta)
        fun aspettano() = runBlocking { servizi.archivio.notifiche().pagina(0, 100).filter { it.rispostaIl == null }.map { it.testo } }
        assertEquals(emptyList<String?>(), aspettano())
        arriva(domanda, risposta, Messaggio(ora + 3, "Lia Inventata", "Porti il pane?"))
        assertEquals(listOf<String?>("Porti il pane?"), aspettano())
    }

    @Test
    fun `sparita, senza risposta o passata a un'altra chat non parte niente`() = runBlocking<Unit> {
        app.installa("Chat Finta", "finta.chat")
        val senza = arriva(Messaggio(ora, "Lia Inventata", "Ci sei?"), risposta = null)
        assertEquals(EsitoRisposta.Sparita, registro.rispondi(senza, tocco("Sì")))
        val lia = arriva(Messaggio(ora + 1, "Lia Inventata", "Allora?"))
        assertEquals(listOf(Strada(Porta.CHAT, siRisponde = true)), registro.strade(listOf(lia)))
        arriva(Messaggio(ora + 2, "Ugo Inventato", "Sei a casa?"), chi = "Ugo Inventato")
        assertEquals("la stessa notifica adesso è di Ugo", EsitoRisposta.Sparita, registro.rispondi(lia, tocco("Sì")))
        assertEquals("né si promette la chat di Lia", listOf(Strada(Porta.APP, siRisponde = false)), registro.strade(listOf(lia)))
        val ugo = servizi.archivio.notifiche().pagina(0, 100).last()
        // Certe app scrivono il nome solo nel titolo.
        val soloTitolo = ugo.copy(conversazione = null, mittente = null, titolo = "Lia Inventata")
        assertEquals(listOf(Strada(Porta.APP, siRisponde = false)), registro.strade(listOf(soloTitolo)))
        registro.sparisce("k", android.service.notification.NotificationListenerService.REASON_CANCEL, null, false)
        registro.finito()
        assertEquals(EsitoRisposta.Sparita, registro.rispondi(ugo, tocco("Sì")))
        assertEquals(emptyList<String?>(), usciti())
    }
}
