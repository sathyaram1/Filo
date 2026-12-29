package red.filo.app.aree.filtro

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Process
import android.service.notification.NotificationListenerService.REASON_LISTENER_CANCEL
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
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
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.ascolto.arrivata
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.improntaDellaChiave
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

/** Una chat di gruppo come la manda WhatsApp (una notifica per chat, coi messaggi non letti dentro), col registro vero. */
@RunWith(AndroidJUnit4::class)
class SondaFiltroTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val reti = app.getSystemService(ConnectivityManager::class.java)

    private class Giudicante : Modello {
        val uscito = java.util.concurrent.CopyOnWriteArrayList<String>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            uscito += testo
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = "ahah" in riga.getString("testo").lowercase()
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"esito":"${if (inutile) "da_parte" else "suona"}","aspetta":${!inutile},"rumore":$inutile,"frase":"in breve","perche":"${if (inutile) "sono risate" else "ti fanno una domanda"}"}""" + "\n"))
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
        shadowOf(reti).setNetworkCapabilities(reti.activeNetwork, ShadowNetworkCapabilities.newInstance().also { shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) })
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

    /** Ciò che fa ServizioAscolto.onNotificationPosted. → se l'originale è stata tolta. */
    private fun posta(vararg messaggi: M, chat: String = "Calcetto", unaVolta: Boolean = false, quando: Long = messaggi.last().quando, discoPieno: Boolean = false): Boolean {
        val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(chat).setGroupConversation(true)
        messaggi.forEach { stile.addMessage(it.testo, it.quando, Person.Builder().setName(it.chi).build()) }
        val n = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setStyle(stile).setCategory(Notification.CATEGORY_MESSAGE).setOnlyAlertOnce(unaVolta)
            .setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE)).build()
        val sbn = StatusBarNotification("finta.chat", "finta.chat", chat.hashCode(), null, 10_001, 1, 0, n, Process.myUserHandle(), quando)
        tendina.dentro.removeAll { it.key == sbn.key }
        tendina.dentro += sbn
        val letta = arrivata(app, sbn, null, dalVivo = true)
        val arrivo = Arrivo(sbn, registro.righe(letta), true, tendina)
        val tolta = veloce.motore.subito(arrivo)
        if (tolta) check(veloce.motore.haTolto(improntaDellaChiave(sbn.key))) { "$REASON_LISTENER_CANCEL" }
        registro.arriva(n.contentIntent, 0, true, arrivo, tolta) { if (discoPieno) throw android.database.sqlite.SQLiteFullException() else letta }
        runBlocking { registro.finito() }
        return tolta
    }

    /** Tutto ciò che si legge nella tendina: le notifiche vere rimaste e le copie di Filo. */
    private fun nellaTendina(): List<String> = (tendina.dentro.map { it.notification } + avvisi.activeNotifications.map { it.notification })
        .flatMap { n -> NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)?.messages.orEmpty().map { "${it.person?.name}: ${it.text}" } }

    private fun righe(): List<RigaNotifica> = runBlocking { servizi.archivio.notifiche().ultime(100).first() }
    private fun riga(testo: String) = righe().first { it.testo == testo }
    private fun esito(testo: String) = finche("esito di $testo") { riga(testo).esito != null }
    private fun regole(prova: (List<RigaFonte>) -> Boolean) { finche("regole") { runBlocking { prova(veloce.motore.fonti.tutte()) } }; Thread.sleep(200) }
    private fun zittita() = regole { f -> f.any { it.zittitaIl != null } }

    @Test
    fun `r1 la domanda non letta resta nella tendina quando arriva il rumore dopo`() {
        val luca = m("Luca", "Nina ci sei giovedì?")
        assertFalse(posta(luca)); esito(luca.testo)
        val uno = m("Marco", "ahah")
        assertFalse(posta(luca, uno)); esito(uno.testo); zittita()
        assertTrue("prima c'è: ${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
        val due = m("Marco", "ahah due")
        assertTrue(posta(luca, uno, due)); esito(due.testo)
        Thread.sleep(500)
        println("SONDA r1 ${riga(luca.testo)} tendina=${nellaTendina()}")
        assertTrue("dopo il rumore non c'è più: ${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
    }

    @Test
    fun `r1b un aggiornamento senza messaggi nuovi non porta via la domanda non letta`() {
        val luca = m("Luca", "Nina ci sei giovedì?")
        assertFalse(posta(luca)); esito(luca.testo)
        val uno = m("Marco", "ahah")
        assertFalse(posta(luca, uno)); esito(uno.testo); zittita()
        ora += 60_000
        posta(luca, uno, unaVolta = true, quando = ora)
        Thread.sleep(2_500)
        assertTrue("dopo l'aggiornamento: ${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
    }

    @Test
    fun `r1c il messaggio di chi suona sempre resta nella tendina`() {
        val uno = m("Marco", "ahah")
        assertFalse(posta(uno)); esito(uno.testo); zittita()
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, "Mamma"), Come.SUONA_SEMPRE) }
        regole { it.size == 2 }
        val mamma = m("Mamma", "sono in ospedale")
        assertFalse(posta(mamma)); esito(mamma.testo)
        val due = m("Marco", "ahah due")
        assertTrue(posta(mamma, due)); esito(due.testo)
        Thread.sleep(500)
        assertTrue("dopo il rumore: ${nellaTendina()}", "Mamma: ${mamma.testo}" in nellaTendina())
    }

    @Test
    fun `r1d dopo che Android ha chiuso e riaperto Filo la copia non perde la domanda`() {
        val uno = m("Marco", "ahah")
        assertFalse(posta(uno)); esito(uno.testo); zittita()
        tendina.dentro.clear()
        val luca = m("Luca", "Nina ci sei giovedì?")
        assertTrue(posta(luca)); esito(luca.testo)
        assertTrue("${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
        veloce.motore = veloce.nuovo(servizi).also { it.avvia() }
        finche("acceso") { veloce.motore.riguarda("") }
        Thread.sleep(1_000)
        val dario = m("Dario", "ahah tre")
        posta(dario)
        Thread.sleep(2_500)
        assertTrue("dopo la ripartenza: ${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
    }

    @Test
    fun `r2 il testo di chi non va mandato fuori non esce insieme a quello di un altro`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno.testo); zittita()
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, "Bianchi"), Come.NON_FUORI) }
        regole { it.size == 2 }
        val bianchi = m("Bianchi", "il fascicolo segreto è pronto")
        val due = m("Marco", "ahah due")
        posta(bianchi, due); esito(due.testo)
        Thread.sleep(500)
        println("SONDA r2 ${modello.uscito.last()}")
        assertFalse("è uscito: ${modello.uscito.last()}", modello.uscito.any { "fascicolo" in it })
    }

    @Test
    fun `r2b il testo di chi non va mandato fuori non esce come esempio`() {
        val bianchi = m("Bianchi", "il fascicolo segreto è pronto")
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, "Bianchi"), Come.NON_FUORI) }
        regole { it.size == 1 }
        posta(bianchi); esito(bianchi.testo)
        runBlocking { registro.giudica(riga(bianchi.testo).id, RigaNotifica.Giudizio.DOVEVA_SUONARE) }
        val due = m("Marco", "ahah due")
        posta(bianchi, due); esito(due.testo)
        assertFalse("è uscito: ${modello.uscito.last()}", modello.uscito.any { "fascicolo" in it })
    }

    @Test
    fun `r2c chi suona sempre suona anche se il rumore arriva insieme`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno.testo); zittita()
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, "Mamma"), Come.SUONA_SEMPRE) }
        regole { it.size == 2 }
        val mamma = m("Mamma", "ahah chiamami")
        val due = m("Marco", "ahah due")
        val tolta = posta(mamma, due); esito(due.testo)
        Thread.sleep(1_000)
        println("SONDA r2c tolta=$tolta ${riga(mamma.testo)} copie=${avvisi.activeNotifications.map { it.notification.channelId }}")
        assertTrue("non ha suonato: ${riga(mamma.testo).esito}", !tolta || avvisi.activeNotifications.any { it.notification.channelId == Copie.SUONA })
    }

    @Test
    fun `r3 se il telefono non riesce a scrivere il messaggio fermato suona`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno.testo); zittita()
        tendina.dentro.clear()
        val luca = m("Luca", "Nina ci sei giovedì?")
        assertTrue(posta(luca, discoPieno = true))
        Thread.sleep(3_000)
        assertTrue("sparita e muta: ${nellaTendina()}", avvisi.activeNotifications.any { it.notification.channelId == Copie.SUONA })
    }

    @Test
    fun `r5 con quaranta notifiche mute nella tendina la quarantunesima tace ancora, o la pagina lo dice`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno.testo)
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.APP, "finta.chat", null, "Chat"), Come.ZITTA) }
        regole { f -> f.any { it.regola == RigaFonte.Regola.MAI } }
        val tolte = (1..42).map { posta(m("Marco", "ahah $it"), chat = "Gruppo $it") }
        println("SONDA r5 ferme ${tolte.count { it }} di 42, pagina: ${veloce.motore.fermo.value}")
        assertEquals(42, tolte.count { it })
    }
}
