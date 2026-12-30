// Si copia in android/app/src/test/kotlin/red/filo/app/aree/filtro/VerificaGiro4Test.kt e si lancia:
// npm run android:test -- --tests '*VerificaGiro4Test*'
package red.filo.app.aree.filtro

import android.app.Notification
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
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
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
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaNotifica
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
    private val reti = app.getSystemService(ConnectivityManager::class.java)

    private class Giudicante : Modello {
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = "ahah" in riga.getString("testo").lowercase()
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

    private val veloce = Veloce()
    private val servizi = ServiziFinti(app, listOf(Ascolto, veloce), modello = Giudicante()).also {
        it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO
        it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
    }
    private val registro = Ascolto.registro(servizi)
    private val tendina = TendinaFinta()
    private var ora = System.currentTimeMillis() - 3_600_000

    @Before
    fun prepara() {
        shadowOf(reti).setNetworkCapabilities(reti.activeNetwork, ShadowNetworkCapabilities.newInstance().also { shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) })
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

    private fun chat(chi: String, testo: String, gruppo: String? = "Calcetto") {
        ora += 60_000
        val stile = NotificationCompat.MessagingStyle(Person.Builder().setName("Tu").build()).setConversationTitle(gruppo).setGroupConversation(gruppo != null)
            .addMessage(testo, ora, Person.Builder().setName(chi).build())
        val n = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE))
            .setStyle(stile).setCategory(Notification.CATEGORY_MESSAGE).build()
        val sbn = StatusBarNotification("finta.chat", "finta.chat", (gruppo ?: chi).hashCode(), null, 10_001, 1, 0, n, Process.myUserHandle(), ora)
        tendina.dentro.removeAll { it.key == sbn.key }
        tendina.dentro += sbn
        val letta = arrivata(app, sbn, null, dalVivo = true).let { a ->
            Arrivata(a.chiave, a.pacchetto, a.app, "Messaggi", a.conversazione, a.mittente, a.titolo, a.testo, a.messaggi, a.quando, a.gruppo, a.riepilogo, a.diAndroid, true, a.sms, a.siAggiorna)
        }
        val arrivo = Arrivo(sbn, registro.righe(letta), true, false, tendina)
        registro.arriva(n.contentIntent, 0, true, arrivo, veloce.motore.subito(arrivo)) { letta }
        runBlocking { registro.finito() }
    }

    private fun riga(testo: String): RigaNotifica? = runBlocking { servizi.archivio.notifiche().ultime(200).first() }.find { it.testo == testo }
    private fun giudicata(testo: String) { finche("esito di $testo") { riga(testo)?.esito != null }; Thread.sleep(200) }
    private fun fonti() = runBlocking { veloce.motore.fonti.tutte() }
    private fun di(vararg cosa: Pair<String, String>) = runBlocking { FiltroFonte(servizi, veloce.motore.fonti).esegui(JSONObject(cosa.toMap())) }.also { Thread.sleep(200) }
    private fun suonaPerPoco(gruppo: String) {
        runBlocking { veloce.motore.fonti.cambia(Fonte(Genere.CHAT, "finta.chat", "Chat", gruppo), Come.SUONA_SEMPRE, scade = System.currentTimeMillis() + 300) }
        Thread.sleep(700)
    }

    @Test
    fun `r1 una regola detta prima che la persona scriva si toglie a parole`() {
        di("fonte" to "Bianchi", "come" to "suona_sempre")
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
        chat("Marco", "ciao a tutti"); giudicata("ciao a tutti")
        suonaPerPoco("Calcetto")
        for (i in 1..3) { chat("Marco", "ahah $i"); giudicata("ahah $i") }
        assertTrue("la regola è finita, e il gruppo suona ancora a ogni risata", fonti().any { it.zittitaIl != null })
    }

    @Test
    fun `r2 finita una regola «Non doveva suonare» ha ancora effetto`() {
        suonaPerPoco("Famiglia")
        chat("Zia", "ahah", "Famiglia"); Thread.sleep(400)
        val riga = runBlocking { servizi.archivio.notifiche().ultime(10).first() }.first { it.conversazione == "Famiglia" }
        assertTrue("il menu non fa niente e non dice niente", runBlocking { registro.giudica(riga.id, Giudizio.NON_DOVEVA_SUONARE) } != null)
    }
}
