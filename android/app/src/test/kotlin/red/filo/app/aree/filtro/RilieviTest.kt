// Prove del giro 1 per i rilievi 1-4. Per lanciarle: copia questo file, col nome RilieviTest.kt, in
// android/app/src/test/kotlin/red/filo/app/aree/filtro/ e poi npm run android:test -- --tests '*filtro.RilieviTest*'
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

/** Chat come le mandano le app di messaggi (una notifica per chat, coi messaggi non letti dentro), col registro vero. */
@RunWith(AndroidJUnit4::class)
class RilieviTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val reti = app.getSystemService(ConnectivityManager::class.java)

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

    /** Ciò che fa il servizio di ascolto quando arriva una notifica. → se l'originale è stata tolta. */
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
        registro.arriva(n.contentIntent, 0, true, arrivo, tolta) { if (discoPieno) throw SQLiteFullException() else letta }
        runBlocking { registro.finito() }
        return tolta
    }

    /** Ciò che si legge nella tendina: le notifiche vere rimaste e le copie di Filo. */
    private fun nellaTendina(): List<String> = (tendina.dentro.map { it.notification } + avvisi.activeNotifications.map { it.notification })
        .flatMap { n -> NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)?.messages.orEmpty().map { "${it.person?.name}: ${it.text}" } }

    private fun suona() = avvisi.activeNotifications.any { it.notification.channelId == Copie.SUONA }
    private fun riga(testo: String): RigaNotifica = runBlocking { servizi.archivio.notifiche().ultime(100).first() }.first { it.testo == testo }
    private fun esito(m: M) { finche("esito di ${m.testo}") { riga(m.testo).esito != null }; Thread.sleep(500) }
    private fun regole(prova: (List<RigaFonte>) -> Boolean) { finche("regole") { runBlocking { prova(veloce.motore.fonti.tutte()) } }; Thread.sleep(200) }
    private fun zittita() = regole { f -> f.any { it.zittitaIl != null } }
    private fun regola(nome: String, come: Come) { runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, nome), come) }; regole { f -> f.any { it.regola != null } } }

    // --- r1: un messaggio non letto che contava sparisce dalla tendina col rumore che arriva dopo ---

    @Test
    fun `r1 la domanda non letta resta nella tendina quando arriva il rumore dopo`() {
        val luca = m("Luca", "Nina ci sei giovedì?")
        posta(luca); esito(luca)
        val uno = m("Marco", "ahah")
        posta(luca, uno); esito(uno); zittita()
        val due = m("Marco", "ahah due")
        posta(luca, uno, due); esito(due)
        assertTrue("${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
    }

    @Test
    fun `r1 un aggiornamento senza messaggi nuovi non porta via la domanda non letta`() {
        val luca = m("Luca", "Nina ci sei giovedì?")
        posta(luca); esito(luca)
        val uno = m("Marco", "ahah")
        posta(luca, uno); esito(uno); zittita()
        posta(luca, uno, quando = uno.quando + 60_000)
        Thread.sleep(2_500)
        assertTrue("${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
    }

    @Test
    fun `r1 il messaggio di chi suona sempre resta nella tendina`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno); zittita()
        regola("Mamma", Come.SUONA_SEMPRE)
        val mamma = m("Mamma", "sono in ospedale")
        posta(mamma); esito(mamma)
        val due = m("Marco", "ahah due")
        posta(mamma, due); esito(due)
        assertTrue("${nellaTendina()}", "Mamma: ${mamma.testo}" in nellaTendina())
    }

    @Test
    fun `r1 dopo che Android ha chiuso e riaperto Filo la copia non perde la domanda`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno); zittita()
        tendina.dentro.clear()
        val luca = m("Luca", "Nina ci sei giovedì?")
        posta(luca); esito(luca)
        veloce.motore = veloce.nuovo(servizi).also { it.avvia() }
        finche("acceso") { veloce.motore.riguarda("") }
        Thread.sleep(1_000)
        posta(m("Dario", "ahah tre"))
        Thread.sleep(2_500)
        assertTrue("${nellaTendina()}", "Luca: ${luca.testo}" in nellaTendina())
    }

    // --- r2: le regole su una persona guardano solo l'ultimo messaggio della chat ---

    @Test
    fun `r2 il testo di chi non va mandato fuori non esce insieme a quello di un altro`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno); zittita()
        regola("Bianchi", Come.NON_FUORI)
        val due = m("Marco", "ahah due")
        posta(M("Bianchi", "il fascicolo segreto è pronto", due.quando - 1_000), due); esito(due)
        assertFalse("è uscito: ${modello.uscito.last()}", modello.uscito.any { "fascicolo" in it })
    }

    @Test
    fun `r2 il testo di chi non va mandato fuori non esce come esempio di una correzione`() {
        regola("Bianchi", Come.NON_FUORI)
        val bianchi = m("Bianchi", "il fascicolo segreto è pronto")
        posta(bianchi); esito(bianchi)
        runBlocking { registro.giudica(riga(bianchi.testo).id, RigaNotifica.Giudizio.DOVEVA_SUONARE) }
        val due = m("Marco", "ahah due")
        posta(bianchi, due); esito(due)
        assertFalse("è uscito: ${modello.uscito.last()}", modello.uscito.any { "fascicolo" in it })
    }

    @Test
    fun `r2 chi suona sempre suona anche se il rumore arriva insieme`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno); zittita()
        regola("Mamma", Come.SUONA_SEMPRE)
        val due = m("Marco", "ahah due")
        val mamma = M("Mamma", "ahah chiamami", due.quando - 1_000)
        val tolta = posta(mamma, due); esito(due)
        assertTrue("non ha suonato: ${riga(mamma.testo).esito}", !tolta || suona())
    }

    // --- r3 e r4 ---

    @Test
    fun `r3 se il telefono non riesce a scrivere il messaggio fermato suona`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno); zittita()
        tendina.dentro.clear()
        posta(m("Luca", "Nina ci sei giovedì?"), discoPieno = true)
        Thread.sleep(3_000)
        assertTrue("sparita e muta: ${nellaTendina()}", suona())
    }

    @Test
    fun `r4 con quaranta notifiche mute nella tendina la successiva tace ancora, o la pagina dice che il filtro è fermo`() {
        val uno = m("Marco", "ahah")
        posta(uno); esito(uno)
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.APP, "finta.chat", null, "Chat"), Come.ZITTA) }
        regole { f -> f.any { it.regola == RigaFonte.Regola.MAI } }
        val ferme = (1..42).count { posta(m("Marco", "ahah $it"), chat = "Gruppo $it") }
        assertTrue("ferme $ferme di 42", ferme == 42 || veloce.motore.fermo.value != null)
    }
}
