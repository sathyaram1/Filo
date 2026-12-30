// Si lancia da android/app/src/test/kotlin/red/filo/app/aree/filtro/VerificaGiro3Test.kt:
// npm run android:test -- --tests '*VerificaGiro3Test*'
package red.filo.app.aree.filtro

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Process
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowNetworkCapabilities
import red.filo.app.FiloApp
import red.filo.app.aree.ascolto.Arrivata
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.ascolto.arrivata
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.FiltroDelleNotifiche
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.TendinaFinta

/** Terzo giro di verifica di #3578. Persone e testi sono inventati. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro3Test {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)

    /** Risate e sconti sono rumore, il resto conta. */
    private class Giudicante : Modello {
        val uscito = CopyOnWriteArrayList<String>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            uscito += testo
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = riga.getString("testo").lowercase().let { "ahah" in it || "sconti" in it }
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"perche":"prova","aspetta":${!inutile},"esito":"${if (inutile) "da_parte" else "suona"}","rumore":$inutile,"frase":"in breve"}""" + "\n"))
            }
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    private class Veloce : Area {
        override val nome = "filtro"
        override val impostazioni = Filtro.impostazioni
        lateinit var motore: Motore
        override fun filtro(servizi: Servizi): FiltroDelleNotifiche = Motore(servizi, tempi = Tempi(raccolta = 150, attesa = 5_000, insieme = 200, limite = 10_000)).also { motore = it }
    }

    private val modello = Giudicante()
    private val veloce = Veloce()
    private val servizi = ServiziFinti(app, listOf(Ascolto, veloce), modello = modello).also {
        it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO
        it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
    }
    private val registro = Ascolto.registro(servizi)
    private val tendina = TendinaFinta()
    private var ora = System.currentTimeMillis() - 3_600_000

    @Before
    fun prepara() {
        app.getSystemService(ConnectivityManager::class.java).let { reti -> shadowOf(reti).setNetworkCapabilities(reti.activeNetwork, ShadowNetworkCapabilities.newInstance().also { shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }) }
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        servizi.aree.filtro
        veloce.motore.avvia()
        registro.aggancia(emptyList())
        finche("acceso") { veloce.motore.riguarda("") }
        runBlocking { registro.finito() }
    }

    @After
    fun chiudi() = servizi.chiudi()

    private fun finche(cosa: String, vero: () -> Boolean) {
        val fine = System.currentTimeMillis() + 20_000
        while (!vero()) { check(System.currentTimeMillis() < fine) { "mai successo: $cosa" }; Thread.sleep(10) }
    }

    private class M(val chi: String, val testo: String, val quando: Long)
    private fun m(chi: String, testo: String): M { ora += 60_000; return M(chi, testo, ora) }

    private fun costruttore() = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE))

    /** Ciò che fa il servizio di ascolto quando arriva una notifica. → se l'originale è stata tolta. */
    private fun arriva(n: Notification, id: Int, quando: Long, pacchetto: String = "finta.chat", canale: String? = null): Boolean {
        val sbn = StatusBarNotification(pacchetto, pacchetto, id, null, 10_001, 1, 0, n, Process.myUserHandle(), quando)
        tendina.dentro.removeAll { it.key == sbn.key }
        tendina.dentro += sbn
        val letta = arrivata(app, sbn, null, dalVivo = true).let { a ->
            Arrivata(a.chiave, a.pacchetto, a.app, canale, a.conversazione, a.mittente, a.titolo, a.testo, a.messaggi, a.quando, a.gruppo, a.riepilogo, a.diAndroid, true, a.sms, a.siAggiorna)
        }
        val arrivo = Arrivo(sbn, registro.righe(letta), true, false, tendina)
        val tolta = veloce.motore.subito(arrivo)
        registro.arriva(n.contentIntent, 0, true, arrivo, tolta) { letta }
        runBlocking { registro.finito() }
        return tolta
    }

    private fun chat(vararg messaggi: M, chat: String? = "Calcetto", gruppo: String? = null, canale: String? = null, pacchetto: String = "finta.chat"): Boolean {
        val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(chat).setGroupConversation(chat != null)
        messaggi.forEach { stile.addMessage(it.testo, it.quando, Person.Builder().setName(it.chi).build()) }
        val b = costruttore().setStyle(stile).setCategory(Notification.CATEGORY_MESSAGE)
        if (gruppo != null) b.setGroup(gruppo).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
        return arriva(b.build(), (chat ?: messaggi.last().chi).hashCode(), messaggi.last().quando, pacchetto, canale)
    }

    private fun semplice(titolo: String, testo: String, pacchetto: String = "finta.consegne"): Boolean {
        ora += 60_000
        return arriva(costruttore().setContentTitle(titolo).setContentText(testo).build(), 7, ora, pacchetto, "Notifiche")
    }

    private fun zittita() { finche("zittita") { runBlocking { veloce.motore.fonti.tutte() }.any { it.zittitaIl != null } }; Thread.sleep(150) }
    private fun canale() = avvisi.activeNotifications.singleOrNull()?.notification?.channelId

    @Test
    fun `r1 una risata subito dopo non toglie il suono a ciò che conta`() {
        chat(m("Marco", "ahah")); zittita()
        val conta = m("Luca", "Nina ci sei giovedì?")
        chat(conta)
        finche("suona") { canale() == Copie.SUONA }
        Thread.sleep(450)
        chat(conta, m("Marco", "ahah due"))
        // Un aggiornamento muto della stessa notifica ferma il suono: vedi giro3-r1-suono-tagliato.kt sul telefono.
        repeat(100) { assertEquals("appena cominciato a suonare", Copie.SUONA, canale()); Thread.sleep(10) }
    }

    @Test
    fun `r2 Guarda prima manda solo quelle di ieri`() = runBlocking {
        servizi.impostazioni.scrivi(Filtro.ACCESO, false)
        val ieri = LocalDate.now().minusDays(1)
        suspend fun vecchia(testo: String, giorno: LocalDate, giudizio: Giudizio?) = servizi.archivio.notifiche().aggiungi(RigaNotifica(
            chiave = testo, pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = "Calcetto", mittente = "Marco", titolo = null, testo = testo, coperta = false,
            quando = giorno.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), giorno = "$giorno", suonata = true, giudizio = giudizio,
        ))
        vecchia("la caparra è nel cassetto blu", ieri.minusDays(5), Giudizio.DOVEVA_SUONARE)
        vecchia("ahah di ieri", ieri, null)
        val guarda = Guarda(servizi)
        guarda.comincia()
        finche("guardate") { guarda.vista.value?.esiti != null }
        assertFalse("esce anche il testo di sei giorni fa: ${modello.uscito}", modello.uscito.any { "caparra" in it })
    }

    @Test
    fun `r3 una persona nuova suona la prima volta anche se Filo ha zittito quel tipo di notifica`() {
        semplice("Offerta", "Sconti del weekend", pacchetto = "finta.annunci"); zittita()
        assertFalse("la prima di Carla è stata fermata", chat(m("Carla", "ahah scusa ho sbagliato persona"), chat = null, canale = "Notifiche", pacchetto = "finta.annunci"))
    }

    /** Come Telegram: con due chat da leggere il suono lo fa il riepilogo. */
    @Test
    fun `r4 il riepilogo non suona per una risata quando c'è un'altra chat da leggere`() {
        fun riepilogo(quando: Long) = arriva(costruttore().setContentTitle("Chat").setContentText("messaggi").setGroup("g").setGroupSummary(true).build(), 1, quando)
        val famiglia = m("Zia", "ci vediamo domenica")
        chat(famiglia, chat = "Famiglia", gruppo = "g"); riepilogo(famiglia.quando)
        val uno = m("Marco", "ahah")
        chat(uno, gruppo = "g"); riepilogo(uno.quando); zittita()
        val due = m("Marco", "ahah due")
        assertTrue(chat(uno, due, gruppo = "g"))
        assertTrue("il riepilogo suona per una risata", riepilogo(due.quando))
    }

    @Test
    fun `r5 un secondo ordine con le stesse parole suona anche se il primo è ancora lì`() {
        semplice("Offerta", "Sconti del weekend"); zittita()
        semplice("Nuovo ordine", "Accetta entro 40 secondi")
        finche("il primo suona") { canale() == Copie.SUONA }
        Thread.sleep(1_000)
        semplice("Nuovo ordine", "Accetta entro 40 secondi")
        Thread.sleep(3_000)
        assertEquals("il secondo non suona", Copie.SUONA, canale())
    }
}
