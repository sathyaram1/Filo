package red.filo.app.aree.ascolto

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.ascolto.Arrivata.Messaggio
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi
import red.filo.app.finti.ServiziFinti
import android.service.notification.NotificationListenerService.*

@RunWith(AndroidJUnit4::class)
class EsploraTest {
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>()).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
    private val oggi = LocalDate.of(2026, 3, 11).inizio()
    private var ora = oggi + 9 * ORA
    private var registro = Registro(servizi, { ora }, { null }, { 0L })
    private var chiavi = 0
    private val out = StringBuilder()

    @Before fun prima() = runBlocking { Ascolto.registro(servizi.contesto.servizi).finito(); registro.aggancia(emptyList()); registro.finito() }
    @After fun chiudi() { java.io.File("/tmp/filo-esplora.txt").appendText(out.toString()); servizi.archivio.close() }

    private fun arriva(vararg quali: Arrivata) = runBlocking { quali.forEach { a -> registro.arriva(null, 20, true) { a } }; registro.finito() }
    private fun sparisce(chiave: String, motivo: Int, gruppo: String? = null, riepilogo: Boolean = false) = runBlocking { registro.sparisce(chiave, motivo, gruppo, riepilogo); registro.finito() }
    private fun viste(): List<RigaNotifica> = runBlocking { servizi.archivio.notifiche().pagina(0, 5000) }.filterNot { it.nascosta }
    private fun app(testo: String, titolo: String = "Avviso", app: String = "Negozio Finto", pacchetto: String = "finta.negozio", chiave: String = "n${chiavi++}", quando: Long = ora, sms: Boolean = false) =
        Arrivata(chiave, pacchetto, app, canale = "Generali", titolo = titolo, testo = testo, quando = quando, suonata = true, sms = sms)
    private fun sms(testo: String, da: String) = app(testo, titolo = da, app = "Messaggi", pacchetto = "finta.sms", sms = true)
    private fun chat(vararg m: Messaggio, chi: String = "Lia Inventata") = Arrivata("chat$chi", "finta.chat", "Chat Finta", conversazione = chi, titolo = chi, testo = m.last().testo, messaggi = m.toList(), quando = m.maxOf { it.quando })
    private fun m(minuto: Int, testo: String, da: String? = "Lia Inventata") = Messaggio(ora + minuto * 60_000L, da, testo)
    private fun dico(s: String) { out.append(s).append('\n') }
    private fun giorno() = runBlocking { servizi.filo.flusso().first() }.map { (it.cosa as CosaNelFilo.Gruppo).titolo }
    private fun riga(r: RigaNotifica) = "${r.app}|${r.conversazione}|${r.mittente}|${r.titolo}|${r.testo}|cop=${r.coperta}|ris=${r.riservata}|fine=${r.fine}|${ora(r.quando)}"

    @Test fun e_salute() {
        dico("== SALUTE, SMS da numero o da nome qualunque")
        for (t in listOf("Le ricordiamo la visita cardiologica del 14/03 alle 9:30", "Promemoria: visita oculistica il 14/03 ore 9", "Le ricordiamo l'appuntamento per ecografia addome il 14/03", "Risonanza magnetica prenotata per il 14/03", "I suoi esami sono pronti e scaricabili dal portale", "Gli esiti sono disponibili online", "Il referto e' disponibile", "La ricetta e' pronta: NRE 1234", "Ricetta medica inviata", "Il farmaco prenotato e' arrivato in farmacia", "Il suo vaccino e' prenotato per il 14/03", "Prenotazione CUP confermata per il 14/03", "La informiamo che il tampone e' negativo", "Studio Dentistico Finto: le ricordiamo la seduta di igiene del 14/03", "Appuntamento col ginecologo spostato al 14/03", "Il dott. Finto la aspetta il 14/03 alle 9", "Le ricordiamo la seduta di fisioterapia", "Your test results are ready", "Your prescription is ready for pickup", "Reminder: your appointment with Dr. Finto is on 14 March"))
            { arriva(sms(t, "+39 02 0000000")); dico("${viste().last().riservata} <= $t") }
        dico("== BANCA, SMS da numero o nome non in elenco")
        for (t in listOf("Hai pagato 42,00 EUR presso Bar Finto", "Pagato 42,00 EUR presso Bar Finto", "Bonifico di 900 EUR ricevuto da Ugo", "Addebito di 42 EUR", "Prelievo di 200 EUR ATM Roma", "Il saldo e' di 1200 EUR", "Saldo: 1200 EUR", "La rata del prestito scade il 14/03", "Rata n. 4 di 200 EUR in scadenza", "Rata di 200 euro non pagata", "Giroconto di 900 EUR eseguito", "Accredito stipendio 1500 EUR", "La tua richiesta di prestito e' stata approvata", "Nuovo accesso al tuo conto da Chrome", "Il tuo finanziamento e' stato approvato", "Carta bloccata. Chiama il numero verde", "Transazione di 42 EUR", "Movimento carta 42 EUR Bar Finto", "Ricarica di 20 EUR effettuata", "Versamento di 200 EUR eseguito", "Autorizzazione 42 EUR Bar Finto"))
            { arriva(sms(t, "BBVA")); dico("${viste().last().riservata} <= $t") }
        dico("== riepiloghi")
        arriva(Arrivata("rs", "finta.sms", "Messaggi", titolo = "2 nuovi messaggi", testo = "InfoBanca Accesso da un nuovo dispositivo\nLia ciao", quando = ora, gruppo = "g", riepilogo = true, sms = true)); dico(riga(viste().last()))
        dico("== gruppo che si svuota")
        fun g(k: String, r: Boolean, t: String) = Arrivata(k, "finta.posta", "Posta", titolo = k, testo = t, quando = ora, gruppo = "gg", riepilogo = r)
        arriva(g("figlia", false, "una mail"), g("sopra", true, "1 nuova")); val n = viste().size
        sparisce("figlia", REASON_CANCEL, "gg"); ora += 60_000; arriva(g("sopra", true, "0 nuove"))
        dico("prima $n dopo ${viste().size}: " + riga(viste().last()))
    }
    @Test fun f_nomi() {
        dico("== NOMI COPERTI")
        for ((chi, t) in listOf("MAMMA" to "ho la verifica di latino", "NONNO" to "conferma per domenica", "Classe 3B 2025" to "domani verifica di storia", "PAPA" to "ho perso il pin", "Calcetto 2025" to "confermare entro stasera", "LIA ROSSI" to "a che ora l'accesso?", "Famiglia 1984" to "il codice della strada"))
            { arriva(chat(Messaggio(ora + chiavi++ * 1000L, "Ada", t), chi = chi)); dico("$chi / $t => ${riga(viste().last())}") }
        dico(giorno().toString())
    }

    private companion object { const val ORA = 3_600_000L }
}
