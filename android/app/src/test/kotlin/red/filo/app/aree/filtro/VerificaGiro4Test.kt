// Si lancia da android/app/src/test/kotlin/red/filo/app/aree/filtro/VerificaGiro4Test.kt:
// npm run android:test -- --tests '*VerificaGiro4Test*'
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
import red.filo.app.comune.archivio.RigaFonte
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.EsitoAzione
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

/** Quarto giro di verifica di #3578. Persone e testi sono inventati. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro4Test {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val reti = app.getSystemService(ConnectivityManager::class.java)

    private class Giudicante : Modello {
        val uscito = CopyOnWriteArrayList<String>()
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            uscito += testo
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = riga.getString("testo").lowercase().let { t -> listOf("ahah", "sconti", "buongiorno", "novena").any { it in t } }
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"perche":"prova","aspetta":${!inutile},"esito":"${if (inutile) "da_parte" else "suona"}","rumore":$inutile,"frase":"in breve"}""" + "\n"))
            }
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    private class Veloce : Area {
        override val nome = "filtro"
        override val impostazioni = Filtro.impostazioni
        lateinit var motore: Motore
        override fun filtro(servizi: Servizi): FiltroDelleNotifiche = Motore(servizi, tempi = Tempi(raccolta = 20, attesa = 1_500, insieme = 20, limite = 1_500)).also { motore = it }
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

    private fun rete(c: Boolean) = shadowOf(reti).setNetworkCapabilities(reti.activeNetwork, ShadowNetworkCapabilities.newInstance().also { if (c) shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) })

    @Before
    fun prepara() {
        rete(true)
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
        val fine = System.currentTimeMillis() + 8_000
        while (!vero()) { check(System.currentTimeMillis() < fine) { "mai successo: $cosa" }; Thread.sleep(10) }
    }

    private fun costruttore() = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE))

    private fun arriva(n: Notification, id: Int, quando: Long, pacchetto: String, canale: String?): Boolean {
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

    private fun chat(chi: String, testo: String, gruppo: String? = "Calcetto"): Boolean {
        ora += 60_000
        val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(gruppo).setGroupConversation(gruppo != null)
            .addMessage(testo, ora, Person.Builder().setName(chi).build())
        return arriva(costruttore().setStyle(stile).setCategory(Notification.CATEGORY_MESSAGE).build(), (gruppo ?: chi).hashCode(), ora, "finta.chat", "Messaggi")
    }

    private fun semplice(testo: String, pacchetto: String, canale: String, id: Int = testo.hashCode()): Boolean {
        ora += 60_000
        return arriva(costruttore().setContentTitle("Avviso").setContentText(testo).build(), id, ora, pacchetto, canale)
    }

    private fun riga(testo: String): RigaNotifica? = runBlocking { servizi.archivio.notifiche().ultime(200).first() }.find { it.testo == testo }
    private fun esito(testo: String): Esito { finche("esito di $testo") { riga(testo)?.esito != null }; Thread.sleep(200); return riga(testo)!!.esito!! }
    private fun fonti() = runBlocking { veloce.motore.fonti.tutte() }
    private fun zittita(nome: String) { finche("zittita $nome") { fonti().any { it.nome == nome && it.zittitaIl != null } }; Thread.sleep(150) }
    private fun copiaSuona() = avvisi.activeNotifications.count { it.notification.channelId == Copie.SUONA }
    private fun di(vararg cosa: Pair<String, String>) = runBlocking { FiltroFonte(servizi, veloce.motore.fonti).esegui(JSONObject(cosa.toMap())) }.also { Thread.sleep(200) }

    // --- I tre casi della pagina ---

    @Test
    fun `caso 1, il fornaio dorme - il rumore tace, il ragazzo del turno e la madre lo svegliano`() {
        chat("Don Finto", "novena alle 18", "Parrocchia"); zittita("Parrocchia")
        semplice("sconti sul pane", "finta.supermercato", "Offerte"); zittita("Offerte")
        assertTrue(chat("Pia", "novena spostata alle 19", "Parrocchia"))
        assertEquals(Esito.DA_PARTE, esito("novena spostata alle 19"))
        assertTrue(semplice("sconti sul latte", "finta.supermercato", "Offerte"))
        assertEquals(Esito.DA_PARTE, esito("sconti sul latte"))
        assertFalse("il ragazzo del turno, mai sentito prima", chat("Ragazzo Finto", "stanotte non vengo", null))
        assertFalse("la madre", chat("Mamma", "chiamami", null))
        assertEquals(Esito.SUONA, esito("stanotte non vengo"))
        assertEquals(0, copiaSuona())
    }

    @Test
    fun `caso 2, l'avvocata - la classe tace tranne l'uscita anticipata, il cliente non esce, il codice passa`() {
        chat("Mamma di Leo", "buongiorno a tutte", "Classe 3B"); zittita("Classe 3B")
        assertTrue(chat("Mamma di Leo", "uscita anticipata oggi alle 12", "Classe 3B"))
        finche("suona") { copiaSuona() == 1 }
        assertEquals(Esito.SUONA, esito("uscita anticipata oggi alle 12"))
        chat("Bianchi Finto", "vorrei un parere", null); esito("vorrei un parere")
        val detto = di("fonte" to "Bianchi", "come" to "non_mandare_fuori")
        assertTrue(detto.frase, detto is EsitoAzione.Fatta)
        val prima = modello.uscito.size
        assertFalse(chat("Bianchi Finto", "le mando la perizia riservata", null))
        assertFalse(semplice("Il tuo codice di accesso è 482913", "finta.tribunale", "Accessi"))
        Thread.sleep(500)
        assertEquals("non esce niente: ${modello.uscito}", prima, modello.uscito.size)
    }

    @Test
    fun `caso 3, il rider - le promozioni tacciono, gli ordini suonano, senza rete suona tutto`() {
        semplice("sconti sui caschi", "finta.consegne", "Promozioni"); zittita("Promozioni")
        assertTrue(semplice("sconti sulle borse", "finta.consegne", "Promozioni"))
        assertFalse(semplice("Nuovo ordine, 40 secondi", "finta.consegne", "Ordini"))
        chat("Marco", "ahah"); zittita("Calcetto")
        assertTrue(chat("Luca", "Amir ci sei giovedì?"))
        finche("suona") { copiaSuona() == 1 }
        rete(false)
        assertFalse(chat("Marco", "ahah senza rete"))
        assertFalse(semplice("sconti senza rete", "finta.consegne", "Promozioni"))
        rete(true)
        assertTrue(chat("Marco", "ahah di nuovo"))
    }

    // --- Regole dette a parole ---

    @Test
    fun `r1 una regola detta prima che la persona scriva si toglie a parole`() {
        assertTrue(di("fonte" to "Bianchi", "come" to "suona_sempre").frase.startsWith("Bianchi suona sempre"))
        chat("Bianchi Finto", "ahah buon weekend", null); Thread.sleep(400)
        val tolta = di("fonte" to "Bianchi", "come" to "normale")
        val stato = Regole(fonti()).stato(riga("ahah buon weekend")!!, System.currentTimeMillis())
        assertTrue("detto «${tolta.frase}», ma vale ancora: $stato", stato is Stato.Giudica)
    }

    @Test
    fun `r1 anche «non mandarla fuori» detto prima si toglie, col tocco`() {
        di("fonte" to "Bianchi", "come" to "non_mandare_fuori")
        chat("Bianchi Finto", "ahah buon weekend", null); Thread.sleep(400)
        val esito = di("fonte" to "Bianchi", "come" to "normale")
        if (esito is EsitoAzione.NonRiuscita) runBlocking { FiltroFonte(servizi, veloce.motore.fonti).esegui(JSONObject(esito.seguiti.single().argomenti)) }
        val stato = Regole(fonti()).stato(riga("ahah buon weekend")!!, System.currentTimeMillis())
        assertTrue("detto «${esito.frase}», ma vale ancora: $stato", stato is Stato.Giudica)
    }

    @Test
    fun `r2 finita una regola a scadenza Filo torna a togliere il rumore`() {
        chat("Marco", "ciao a tutti"); esito("ciao a tutti")
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.CHAT, "finta.chat", "Chat", "Calcetto"), Come.SUONA_SEMPRE, scade = System.currentTimeMillis() + 300) }
        Thread.sleep(700)
        for (i in 1..3) { chat("Marco", "ahah $i"); esito("ahah $i") }
        assertTrue("la regola è finita, e il gruppo suona ancora a ogni risata: ${fonti().map { it.nome to it.zittitaIl }}", fonti().any { it.zittitaIl != null })
    }

    @Test
    fun `r2 finita una regola «Non doveva suonare» ha ancora effetto`() {
        chat("Marco", "ahah"); zittita("Calcetto")
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.CHAT, "finta.chat", "Chat", "Famiglia"), Come.SUONA_SEMPRE, scade = System.currentTimeMillis() + 300) }
        Thread.sleep(700)
        chat("Zia", "ahah", "Famiglia"); Thread.sleep(400)
        val riga = runBlocking { servizi.archivio.notifiche().ultime(10).first() }.first { it.conversazione == "Famiglia" }
        val evento = runBlocking { registro.giudica(riga.id, Giudizio.NON_DOVEVA_SUONARE) }
        assertTrue("il menu non fa niente e non dice niente", evento != null)
    }
}
