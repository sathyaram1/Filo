package red.filo.app.aree.ascolto

import android.app.Application
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.componenti.TestoToccato
import red.filo.app.comune.contratti.EsitoRisposta

/** La risposta passa da Android come quella scritta nella tendina: l'app la legge col suo `RemoteInput`. */
@RunWith(AndroidJUnit4::class)
class RispostaSulTelefonoTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun lAppRiceveIlTestoToccatoUnaVoltaSola() {
        val arrivate = LinkedBlockingQueue<String>()
        val chat = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intent: Intent) { arrivate += RemoteInput.getResultsFromIntent(intent)?.getCharSequence("testo").toString() }
        }
        ContextCompat.registerReceiver(app, chat, IntentFilter("finta.chat.RISPOSTA"), ContextCompat.RECEIVER_NOT_EXPORTED)
        try {
            val intento = PendingIntent.getBroadcast(app, 1, Intent("finta.chat.RISPOSTA").setPackage(app.packageName), PendingIntent.FLAG_UPDATE_CURRENT or if (android.os.Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val azione = Notification.Action.Builder(null, "Rispondi", intento).addRemoteInput(RemoteInput.Builder("testo").build()).build()
            val risposte = Risposte(app) { 1_000L }
            fun mostra(vararg messaggi: Arrivata.Messaggio) = risposte.arrivata(Arrivata("k", "finta.chat", messaggi = messaggi.toList(), quando = 1_000L, risposta = azione))
            mostra(Arrivata.Messaggio(1_000L, "Lia Inventata", "Vieni stasera?"))
            val tocco = TestoToccato::class.java.getDeclaredConstructor(String::class.java).run { isAccessible = true; newInstance("Sì, alle otto") }
            val esito = risposte.manda("k", tocco) as EsitoRisposta.Affidata
            assertEquals("Sì, alle otto", arrivate.poll(20, TimeUnit.SECONDS))
            assertFalse("l'app non l'ha ancora mostrata", esito.conferma.isCompleted)
            assertEquals(EsitoRisposta.Rifiutata, risposte.manda("k", tocco))
            mostra(Arrivata.Messaggio(1_000L, "Lia Inventata", "Vieni stasera?"), Arrivata.Messaggio(1_001L, null, "Sì, alle otto"))
            assertTrue(esito.conferma.isCompleted)
            intento.cancel()
            val altro = TestoToccato::class.java.getDeclaredConstructor(String::class.java).run { isAccessible = true; newInstance("E poi?") }
            assertEquals("l'app ha ritirato la risposta", EsitoRisposta.Sparita, risposte.manda("k", altro))
            assertEquals(null, arrivate.poll(1, TimeUnit.SECONDS))
        } finally {
            app.unregisterReceiver(chat)
        }
    }
}
