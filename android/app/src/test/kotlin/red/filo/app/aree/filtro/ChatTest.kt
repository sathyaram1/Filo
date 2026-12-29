package red.filo.app.aree.filtro

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.database.sqlite.SQLiteFullException
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Process
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowNetworkCapabilities
import red.filo.app.FiloApp
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.ascolto.arrivata
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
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

/** Le chat come le mandano le app di messaggi, col registro vero: una notifica per chat, coi messaggi non letti di tutti dentro. Persone e testi sono inventati. */
@RunWith(AndroidJUnit4::class)
class ChatTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)

    /** Le risate sono rumore, il resto conta. */
    private class Giudicante : Modello {
        val uscito = CopyOnWriteArrayList<String>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            uscito += testo
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = "ahah" in riga.getString("testo")
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"perche":"prova","aspetta":${!inutile},"esito":"${if (inutile) "da_parte" else "suona"}","rumore":$inutile,"frase":"in breve"}""" + "\n"))
            }
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    private class Veloce : Area {
        override val nome = "filtro"
        override val impostazioni = Filtro.impostazioni
        lateinit var motore: Motore
        override fun filtro(servizi: Servizi): FiltroDelleNotifiche = nuovo(servizi).also { motore = it }
        fun nuovo(servizi: Servizi) = Motore(servizi, tempi = Tempi(raccolta = 20, attesa = 1_500, insieme = 20, limite = 1_500))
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
        servizi.impostazioni.scrivi(Ascolto.ACCESO, true)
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
        val fine = System.currentTimeMillis() + 10_000
        while (!vero()) { check(System.currentTimeMillis() < fine) { "mai successo: $cosa" }; Thread.sleep(10) }
    }

    private class M(val chi: String, val testo: String, val quando: Long)

    private fun m(chi: String, testo: String): M { ora += 60_000; return M(chi, testo, ora) }

    /** Ciò che fa il servizio di ascolto quando arriva una notifica. → se l'originale è stata tolta. */
    private fun posta(vararg messaggi: M, chat: String = "Calcetto", quando: Long = messaggi.last().quando, pieno: Boolean = false): Boolean {
        val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(chat).setGroupConversation(true)
        messaggi.forEach { stile.addMessage(it.testo, it.quando, Person.Builder().setName(it.chi).build()) }
        val n = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setStyle(stile).setCategory(Notification.CATEGORY_MESSAGE)
            .setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE)).build()
        val sbn = StatusBarNotification("finta.chat", "finta.chat", chat.hashCode(), null, 10_001, 1, 0, n, Process.myUserHandle(), quando)
        tendina.dentro.removeAll { it.key == sbn.key }
        tendina.dentro += sbn
        val letta = arrivata(app, sbn, null, dalVivo = true)
        val arrivo = Arrivo(sbn, registro.righe(letta), true, tendina)
        val tolta = veloce.motore.subito(arrivo)
        registro.arriva(n.contentIntent, 0, true, arrivo, tolta) { if (pieno) throw SQLiteFullException() else letta }
        runBlocking { registro.finito() }
        return tolta
    }

    /** Ciò che si legge nella tendina: le notifiche vere rimaste e le copie di Filo. */
    private fun nellaTendina(): List<String> = (tendina.dentro.map { it.notification } + avvisi.activeNotifications.map { it.notification })
        .flatMap { n -> NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)?.messages.orEmpty().map { "${it.text}" } }

    private fun suona() = avvisi.activeNotifications.any { it.notification.channelId == Copie.SUONA }
    private fun riga(testo: String): RigaNotifica = runBlocking { servizi.archivio.notifiche().ultime(100).first() }.first { it.testo == testo }
    private fun esito(m: M): Esito { finche("esito di ${m.testo}") { riga(m.testo).esito != null }; Thread.sleep(300); return riga(m.testo).esito!! }
    private fun regole(prova: (List<RigaFonte>) -> Boolean) { finche("regole") { runBlocking { prova(veloce.motore.fonti.tutte()) } }; Thread.sleep(150) }
    private fun regola(nome: String, come: Come) { runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, nome), come) }; regole { f -> f.any { it.nome == nome } } }

    /** Una risata, che fa zittire la chat. */
    private fun zittisci(vararg prima: M): M = m("Marco", "ahah").also { posta(*prima, it); esito(it); regole { f -> f.any { r -> r.zittitaIl != null } } }

    @Test
    fun `il rumore dopo non porta via dalla tendina un messaggio ancora da leggere`() {
        val luca = m("Luca", "Nina ci sei giovedì?")
        posta(luca); esito(luca)
        val uno = zittisci(luca)
        val due = m("Marco", "ahah due")
        assertTrue(posta(luca, uno, due))
        assertEquals("il suono no, ma resta", Esito.SENZA_SUONO, esito(due))
        assertTrue("${nellaTendina()}", luca.testo in nellaTendina())
        assertFalse(suona())

        // L'app l'aggiorna senza niente di nuovo, poi Android chiude Filo e lo riapre.
        posta(luca, uno, due, quando = due.quando + 30_000)
        Thread.sleep(500)
        assertTrue("dopo un aggiornamento: ${nellaTendina()}", luca.testo in nellaTendina())
        veloce.motore = veloce.nuovo(servizi).also { it.avvia() }
        finche("riacceso") { veloce.motore.riguarda("") }
        Thread.sleep(500)
        posta(m("Dario", "ahah tre"))
        Thread.sleep(500)
        assertTrue("dopo la ripartenza: ${nellaTendina()}", luca.testo in nellaTendina())
    }

    @Test
    fun `le regole di ogni persona valgono anche quando i messaggi arrivano insieme`() {
        regola("Bianchi", Come.NON_FUORI)
        val primo = m("Bianchi", "il fascicolo è pronto")
        posta(primo); esito(primo)
        runBlocking { registro.giudica(riga(primo.testo).id, Giudizio.DOVEVA_SUONARE) }
        val uno = zittisci(primo)
        val due = m("Marco", "ahah due")
        val bianchi = M("Bianchi", "anche l'altro fascicolo è pronto", due.quando - 1_000)
        assertTrue(posta(primo, uno, bianchi, due))
        finche("suona, perché non passa dal modello") { suona() }
        assertEquals(Esito.SUONA, esito(bianchi))
        esito(due)
        assertFalse("il testo di Bianchi non esce, nemmeno come esempio: ${modello.uscito}", modello.uscito.any { "fascicolo" in it })
        assertNull("né si porta sulla barra", registro.daChiedere(riga(bianchi.testo)))
        assertNotNull(registro.daChiedere(riga(due.testo)))

        regola("Mamma", Come.SUONA_SEMPRE)
        posta(m("Mamma", "sono in ospedale"), m("Marco", "ahah tre"), chat = "Famiglia")
        assertEquals(Esito.SUONA, esito(M("Mamma", "sono in ospedale", 0)))
    }

    @Test
    fun `ciò che non si riesce a scrivere suona, e senza più posto per le copie la pagina lo dice`() {
        zittisci()
        tendina.dentro.clear()
        assertTrue(posta(m("Luca", "Nina ci sei giovedì?"), pieno = true))
        finche("suona") { suona() }

        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.APP, "finta.chat", null, "Chat"), Come.ZITTA) }
        regole { f -> f.any { it.regola == RigaFonte.Regola.MAI } }
        var ferme = 0
        while (posta(m("Marco", "ahah"), chat = "Gruppo $ferme")) check(++ferme < 100)
        assertEquals(Motore.PIENO, veloce.motore.fermo.value)
        avvisi.activeNotifications.first { it.tag.startsWith("filtro:") }.let { veloce.motore.sparita(it, android.service.notification.NotificationListenerService.REASON_CLICK) }
        assertNull(veloce.motore.fermo.value)
    }
}
