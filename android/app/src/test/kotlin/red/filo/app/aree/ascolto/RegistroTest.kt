package red.filo.app.aree.ascolto

import android.content.Context
import android.service.notification.NotificationListenerService.REASON_APP_CANCEL
import android.service.notification.NotificationListenerService.REASON_CANCEL
import android.service.notification.NotificationListenerService.REASON_CLICK
import android.service.notification.NotificationListenerService.REASON_GROUP_SUMMARY_CANCELED
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.ascolto.Arrivata.Messaggio
import red.filo.app.comune.archivio.RigaBuco.Causa
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.archivio.RigaTempo.Cosa
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi
import red.filo.app.finti.ServiziFinti

/** Cosa resta scritto delle notifiche, letto dall'archivio dopo che è passato dal registro. Persone, app e codici sono inventati. */
@RunWith(AndroidJUnit4::class)
class RegistroTest {
    private val servizi = ServiziFinti(ApplicationProvider.getApplicationContext<Context>()).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO }
    private val oggi = LocalDate.of(2026, 3, 11).inizio()
    private var ora = oggi + 9 * ORA
    private var fermata: Fermata? = null
    private var acceso = 0L
    private var registro = nuovo()
    private var chiavi = 0

    private fun nuovo() = Registro(servizi, { ora }, { fermata }, { acceso })

    /** L'app vera nasce prima di ogni prova e scrive nella stessa memoria: deve aver finito di avviarsi. */
    @Before
    fun aspettaLApp() = runBlocking { Ascolto.registro(servizi.contesto.servizi).finito() }

    @After
    fun chiudi() = servizi.chiudi()

    private fun aggancia(vararg nellaTendina: Arrivata) = runBlocking {
        registro.aggancia(nellaTendina.map { a -> { a to null } })
        registro.finito()
    }

    private fun arriva(vararg quali: Arrivata) = runBlocking {
        quali.forEach { a -> registro.arriva(null, 20, true) { a } }
        registro.finito()
    }

    private fun sparisce(chiave: String, motivo: Int, gruppo: String? = null, riepilogo: Boolean = false) = runBlocking {
        registro.sparisce(chiave, motivo, gruppo, riepilogo)
        registro.finito()
    }

    private fun tutte(): List<RigaNotifica> = runBlocking { servizi.archivio.notifiche().pagina(0, 1000) }
    private fun viste() = tutte().filterNot { it.nascosta }
    private fun giorno() = servizi.filo.let { filo -> runBlocking { filo.flusso().first() } }.map { it.cosa as CosaNelFilo.Gruppo }
    private fun buchi() = runBlocking { servizi.archivio.ascolto().buchiFra(0, Long.MAX_VALUE).first() }

    private fun app(testo: String?, titolo: String? = "Avviso", pacchetto: String = "finta.negozio", app: String = "Negozio Finto", chiave: String = "n${chiavi++}", canale: String? = "Generali", quando: Long = ora, sms: Boolean = false) =
        Arrivata(chiave, pacchetto, app, canale = canale, titolo = titolo, testo = testo, quando = quando, suonata = true, sms = sms)

    private fun chat(vararg messaggi: Messaggio, chi: String = "Lia Inventata", chiave: String = "chat $chi") =
        Arrivata(chiave, "finta.chat", "Chat Finta", "Messaggi", chi, titolo = chi, testo = messaggi.last().testo, messaggi = messaggi.toList(), quando = messaggi.maxOf { it.quando }, suonata = true)

    private fun m(minuto: Int, testo: String, da: String? = "Lia Inventata") = Messaggio(ora + minuto * 60_000L, da, testo)

    /** Tutto ciò che c'è scritto, senza ciò che può spezzare un codice. */
    private fun scritto() = tutte().joinToString(" | ") { r -> listOfNotNull(r.titolo, r.testo, r.canale, r.conversazione, r.mittente).joinToString(" | ") }

    @Test
    fun `nessun codice e nessun link di accesso arriva nell'archivio, in quaranta forme`() {
        val codici = listOf(
            "Il tuo codice è 482913" to "482913",
            "482913 è il tuo codice di verifica" to "482913",
            "Codice: 48 29 13" to "482913",
            "Il codice di accesso è 482-913. Non condividerlo." to "482913",
            "Il tuo codice di sicurezza: 4 8 2 9 1 3" to "482913",
            "Usa 7741 per entrare" to "7741",
            "PIN temporaneo: 0093" to "0093",
            "OTP 90817263 valido 5 minuti" to "90817263",
            "Codice monouso A7X9K2" to "a7x9k2",
            "Il codice è x7Kp2q" to "x7kp2q",
            "G-482913 è il tuo codice di verifica Google" to "482913",
            "Codice di conferma: AB12-CD34" to "ab12cd34",
            "Il tuo codice è: KXRTPL" to "kxrtpl",
            "Inserisci 3 9 4 1 per confermare l'accesso" to "3941",
            "Codice di sblocco 5521-8840" to "55218840",
            "La tua password provvisoria è Girasole!42" to "girasole42",
            "Password: tramonto" to "tramonto",
            "Your code is 660214" to "660214",
            "660214 is your verification code" to "660214",
            "Your one-time passcode is 66 02 14" to "660214",
            "Use 8812 to sign in to your account" to "8812",
            "Login code: 55190. Do not give this code to anyone" to "55190",
            "Enter Q4T-88Z to verify it's you" to "q4t88z",
            "Your security code: 1029" to "1029",
            "Don't share this OTP: 774411" to "774411",
            "2FA token 339 201" to "339201",
            "Your temporary password is sunflower" to "sunflower",
            "Authentication code – 4471 9902" to "44719902",
            "Tu código es 518200" to "518200",
            "482913" to "482913",
            "482 913" to "482913",
            "Il codice e' ４８２９１３" to "482913",
            "Codice di accesso: quattro otto due nove uno tre" to "quattrootto",
            "Il tuo codice è\n739204" to "739204",
            "Per accedere usa «739204»" to "739204",
            "Codice 73.92.04 per la consegna" to "739204",
            "Accedi da qui: https://esempio.it/entra?t=zq81kk" to "zq81kk",
            "Reimposta la password: https://esempio.it/r/pp77aa" to "pp77aa",
            "Tap to log in: esempio.it/magic/mm55nn" to "mm55nn",
            "Confirm your email https://esempio.it/c/9f8e7d" to "9f8e7d",
        )
        assertEquals(40, codici.size)
        aggancia()
        codici.forEach { (testo, _) -> arriva(app(testo)) }
        // Le strade di lato: il titolo, un messaggio di prima ripetuto, il nome di chi scrive, il canale.
        arriva(app("Non condividerlo con nessuno", titolo = "Codice 112233"), app("Il codice è nel titolo", titolo = "445566"), app("Codice di accesso", canale = "778899"))
        arriva(chat(m(0, "ti mando il codice del portone"), m(1, "990011")))
        val piatto = scritto().lowercase().filter { it.isLetterOrDigit() || it == '|' }
        val rimasti = (codici.map { it.second } + listOf("112233", "445566", "778899", "990011")).filter { it in piatto }
        assertEquals(scritto(), emptyList<String>(), rimasti)
        assertTrue("il resto della frase si legge", "[codice coperto] è il tuo codice di verifica" in scritto())
    }

    @Test
    fun `un codice si copre anche se nessuno lo nomina, se è scritto male o se è fatto di parole`() {
        val casi = listOf(
            "Usa 482913 per completare la registrazione" to "482913", "4829 per attivare il tuo profilo" to "4829", "Inserisci 4829 nell'app" to "4829", "Entra con 482913" to "482913",
            "Enter 4829 to continue" to "4829", "482 913 is your Social Finto number" to "482 913", "Telegram: 48291" to "48291", "il codcie 4829" to "4829", "la pasword nuova: tramonto" to "tramonto",
            "psw: girasole42" to "girasole42", "Pass: tramonto" to "tramonto", "psw tramonto" to "tramonto", "frase di recupero: gatto luna sole" to "gatto",
            "La combinazione della cassaforte è 48-29-13" to "48-29-13", "Lucchetto 482" to "482", "Codice 48,29,13" to "48,29,13", "codice quattro otto due" to "quattro",
            "kxrtpl è il tuo codice" to "kxrtpl", "Use KxRtPl to sign in" to "KxRtPl", "Usa girasole per accedere" to "girasole", "verde-tavolo-luna is your login code" to "tavolo", "PIN 12" to "12", "IL TUO CODICE E GIRASOLE" to "GIRASOLE",
            "Magic link: https://esempio.it/a/9f8e7d" to "9f8e7d", "Attiva il tuo account: https://esempio.it/a/9f8e7d" to "9f8e7d", "Completa la registrazione: https://esempio.it/r/9f8e7d" to "9f8e7d",
            "Recupera il tuo account: esempio.it?u=9f8e7d" to "9f8e7d", "Reset your account: https://esempio.it/u/9f8e7d" to "9f8e7d", "Set a new pass https://esempio.it/x/9f8e7d" to "9f8e7d",
        )
        aggancia()
        casi.forEach { arriva(app(it.first)) }
        assertEquals(emptyList<String>(), casi.zip(tutte()).filter { (caso, riga) -> caso.second in riga.testo.orEmpty() }.map { it.first.first })
    }

    @Test
    fun `chi grida, chi si chiama quasi come una banca e un link a un articolo si leggono`() {
        aggancia()
        val altri = listOf(
            "CONFERMA RIUNIONE DOMANI MATTINA", "Confermato: MARIO ROSSI alle 18:30", "https://esempio.it/authors/ada-inventata", "https://esempio.it/articolo/accessori-moto", "https://esempio.it/notizie/482913",
            "Hai fatto 103210 passi questa settimana", "Chiama il 02 5551234", "La casa costa 250.000 euro", "Conferma appuntamento 14 marzo 2026 ore 9","Che bel panorama: https://esempio.it/foto/9f8e7d",
        )
        altri.forEach { arriva(app(it)) }
        val sms = listOf("Ing. Inventato" to "Il progetto è pronto, passi alle 15", "Ugo Inventato" to "Non mi fido di lui, vediamoci alle 8", "Rossella Inventata" to "La carta non c'è, facciamo una operazione da matti")
        sms.forEach { (da, testo) -> arriva(app(testo, titolo = da, pacchetto = "finta.sms", app = "Messaggi", sms = true)) }
        assertEquals(altri + sms.map { it.second }, tutte().map { it.testo })
    }

    @Test
    fun `un testo enorme non si scrive e non ferma ciò che arriva dopo`() = runBlocking<Unit> {
        aggancia()
        for (pezzo in listOf("1-", "a1_", "x", "A ", "password ciao ", "a.")) for (lungo in listOf(19_000, 200_000)) registro.arriva(null, 1, true) { app("codice " + pezzo.repeat(lungo / pezzo.length)) }
        registro.arriva(null, 1, true) { app("dopo") }
        assertTrue("la fila si è fermata", kotlinx.coroutines.withTimeoutOrNull(20_000) { registro.finito(); true } == true)
        assertEquals("dopo", tutte().last().testo)
        assertEquals(13, tutte().size)
    }

    @Test
    fun `orari, prezzi, indirizzi e altri numeri innocui restano com'erano`() {
        val innocui = listOf(
            "Ci vediamo alle 18:30 davanti al cinema", "Il treno delle 7.42 è in ritardo di 15 minuti", "Offerta: scarpe a 49,90 €", "Il totale è € 1.250,00",
            "Via Mazzini 12, terzo piano", "Consegna in viale Europa 148, 20090 Segrate", "Riunione il 14/03/2026 in sala B", "Partita finita 3-2",
            "Hai fatto 10432 passi oggi", "Domani 21 gradi, pioggia al 60%", "Scaricati 340 MB su 512", "Il pacco 2 di 3 arriva fra le 9 e le 13",
            "Volo in partenza dal gate 24", "Nuovo record: 1988 punti", "Sono al binario 7", "Compleanno di Ada fra 5 giorni", "Compra 6 uova e 2 litri di latte",
            "Il ristorante è al numero 221", "Batteria al 15%", "Leggi l'articolo: https://esempio.it/notizie/2026/03/sagra",
        )
        assertEquals(20, innocui.size)
        aggancia()
        innocui.forEach { arriva(app(it)) }
        assertEquals(innocui, tutte().map { it.testo })
        assertTrue(tutte().none { it.coperta })
    }

    @Test
    fun `di banche, pagamenti e salute resta solo che è arrivata, anche per SMS`() {
        aggancia()
        val casi = listOf(
            app("Hai speso 42 euro da Bar Finto", pacchetto = "it.bancafinta.app", app = "Banca Finta") to Riservata.BANCA,
            app("Pagamento inviato a Ugo Inventato", pacchetto = "finta.wallet", app = "Wallet Finto") to Riservata.PAGAMENTI,
            app("Il referto di Ada è pronto", pacchetto = "finta.referti", app = "Referti Finti") to Riservata.SALUTE,
            app("Hai dormito 5 ore e 12 minuti", pacchetto = "com.fitbit.FitbitMobile", app = "Fitbit") to Riservata.SALUTE,
            app("Prelievo di 200 euro in via Roma", titolo = "InfoBanca", pacchetto = "finta.sms", app = "Messaggi", sms = true) to Riservata.BANCA,
            app("Addebito di 12 euro sulla tua carta", titolo = "+39 333 0000000", pacchetto = "finta.sms", app = "Messaggi", sms = true) to Riservata.BANCA,
            app("Il suo referto è disponibile", titolo = "ASL Finta", pacchetto = "finta.sms", app = "Messaggi", sms = true) to Riservata.SALUTE,
            chat(m(0, "Bonifico di 900 euro ricevuto", "BancaFinta"), chi = "BancaFinta").let {
                Arrivata("sms", "finta.sms", "Messaggi", "Messaggi", "BancaFinta", titolo = "BancaFinta", testo = it.testo, messaggi = it.messaggi, quando = it.quando, sms = true)
            } to Riservata.BANCA,
        )
        casi.forEach { arriva(it.first) }
        assertEquals(casi.map { it.second }, tutte().map { it.riservata })
        assertEquals("", scritto().filter { it.isLetterOrDigit() })
        assertEquals("Notifica della banca, ore 9:00", tutte().first().inUnaRiga(false))
        assertEquals("i nomi non escono nemmeno nella riga del giorno", "7 notifiche", giorno().single().titolo)
        arriva(app("Ci vediamo in via Roma, ho finito dal medico", titolo = "Ugo Inventato", pacchetto = "finta.sms", app = "Messaggi", sms = true))
        assertEquals("Ci vediamo in via Roma, ho finito dal medico", tutte().last().testo)
    }

    @Test
    fun `le banche si riconoscono dal nome dell'app, dal nome di chi manda l'SMS e da ciò che scrive`() {
        aggancia()
        for (nome in listOf("Crédit Agricole Italia", "Findomestic", "Compass", "Agos", "BPER", "Mediolanum", "Barclays", "Santander")) arriva(app("Movimento, app $nome", app = nome, pacchetto = "finta.x${chiavi}"))
        for (da in listOf("CreditAgricole", "Cariparma", "Volksbank", "PopSondrio", "InfoIntesa", "ING")) arriva(app("Accesso, sms $da", titolo = da, pacchetto = "finta.sms", app = "Messaggi", sms = true))
        for (testo in listOf("Hai speso 42,00 EUR presso Bar Finto", "Acquisto di 42 euro presso Bar Finto con carta *1234", "Spesa autorizzata: 42 euro presso Bar Finto", "Autorizzata spesa di EUR 42 presso Bar Finto"))
            arriva(app(testo, titolo = "+39 02 0000000", pacchetto = "finta.sms", app = "Messaggi", sms = true))
        assertEquals(emptyList<String>(), tutte().filter { it.riservata != Riservata.BANCA }.map { it.testo })
    }

    @Test
    fun `cento aggiornamenti di un download sono una riga, e i messaggi che si sommano restano uno per uno`() {
        aggancia()
        repeat(100) { arriva(app("Scaricato $it%", titolo = "gioco.apk", chiave = "download")) }
        assertEquals(listOf("Scaricato 99%"), tutte().map { it.testo })
        val messaggi = (0..4).map { m(it, "messaggio $it") }
        messaggi.indices.forEach { arriva(chat(*messaggi.take(it + 1).toTypedArray())) }
        assertEquals((0..4).map { "messaggio $it" }, tutte().drop(1).map { it.testo })
        assertEquals("ciò che ha scritto l'utente non è una notifica", 0, runBlocking { arriva(chat(*messaggi.toTypedArray(), m(6, "rispondo", da = null))); tutte().size - 6 })
        assertEquals("6 notifiche, fra cui Lia Inventata, Negozio Finto", giorno().single().titolo)
        assertEquals("una misura per arrivo, non per aggiornamento", 6L, runBlocking { servizi.archivio.ascolto().tempi().first() }.single { it.cosa == Cosa.ARRIVO }.quante)
    }

    @Test
    fun `una notizia nuova sotto la stessa notifica è un arrivo, un download che finisce no`() = runBlocking<Unit> {
        aggancia()
        fun notizia(testo: String) = app(testo, titolo = "Notizie", chiave = "news")
        arriva(notizia("Sciopero dei treni"))
        registro.giudica(tutte().single().id, Giudizio.NON_DOVEVA_SUONARE)
        registro.togli(listOf(tutte().single().id))
        registro.elencoChiuso()
        ora += 2 * ORA
        arriva(notizia("Scuole chiuse domani"))
        assertEquals("con la sua ora e senza il giudizio dell'altra", listOf("11:00" to null), viste().map { ora(it.quando) to it.giudizio })
        ora += ORA
        registro = nuovo()
        aggancia(notizia("Vince il Calcetto Finto"))
        assertEquals("arrivata mentre Filo era chiuso", listOf("Scuole chiuse domani", "Vince il Calcetto Finto"), viste().map { it.testo })
        sparisce("news", REASON_CLICK)
        assertEquals("si apre quella che c'è, non le altre", listOf(Fine.NON_SI_SA, Fine.APERTA), viste().map { it.fine })

        fun download(testo: String, avanza: Boolean) = Arrivata("down", "finta.negozio", titolo = "gioco.apk", testo = testo, quando = ora, siAggiorna = avanza)
        arriva(download("In coda", true))
        ora += ORA
        arriva(download("Completato", false))
        assertEquals(3, viste().size)
        assertEquals("Completato", viste().last().testo)
    }

    @Test
    fun `un gruppo di notifiche col suo riepilogo conta solo le sue`() {
        aggancia()
        fun una(chiave: String, riepilogo: Boolean) = Arrivata(chiave, "finta.posta", "Posta Finta", titolo = chiave, testo = "2 nuove", quando = ora, gruppo = "g", riepilogo = riepilogo)
        arriva(una("riepilogo", true), una("prima", false), una("riepilogo", true), una("seconda", false))
        assertEquals(listOf("prima", "seconda"), tutte().map { it.titolo })
        sparisce("riepilogo", REASON_CANCEL, "g", riepilogo = true)
        sparisce("prima", REASON_GROUP_SUMMARY_CANCELED, "g")
        assertEquals("via col gesto fatto sul gruppo", Fine.TOLTA, tutte().first().fine)
    }

    @Test
    fun `un messaggio cancellato dal mittente sparisce anche qui, una chat aperta no`() {
        aggancia()
        val a = m(0, "primo")
        val b = m(1, "una confidenza")
        val c = m(2, "terzo")
        arriva(chat(a, b), chat(a, Messaggio(b.quando, b.da, "Questo messaggio è stato eliminato")))
        assertEquals(listOf("primo"), viste().map { it.testo })
        assertEquals("1 notifica: Lia Inventata", giorno().single().titolo)
        arriva(chat(a, b, c), chat(a, c))
        assertEquals("sparito mentre uno di prima c'è ancora", listOf("primo", "terzo"), viste().map { it.testo })
        val d = m(3, "quarto")
        arriva(chat(c, d))
        assertEquals("il più vecchio uscito per far posto non è cancellato", listOf("primo", "terzo", "quarto"), viste().map { it.testo })
        arriva(chat(c, d, m(5, "la mia risposta", da = null)), chat(d, m(5, "la mia risposta", da = null), m(6, "un'altra", da = null)))
        assertEquals("nemmeno se il posto l'ha preso una risposta dell'utente", 3, viste().size)
        sparisce("chat Lia Inventata", REASON_CLICK)
        assertEquals("aprire la chat non cancella niente", listOf("primo", "terzo", "quarto"), viste().map { it.testo })
        assertEquals(setOf(Fine.APERTA), viste().map { it.fine }.toSet())
        val e = m(7, "quinto")
        val f = m(8, "sesto")
        arriva(chat(e, f), chat(f))
        assertEquals("il primo dei due, sparito senza che arrivasse altro", listOf("primo", "terzo", "quarto", "sesto"), viste().map { it.testo })
        arriva(app("testo", chiave = "singola"), app("This message was deleted", chiave = "singola"))
        assertFalse("testo" in viste().map { it.testo })
    }

    @Test
    fun `ciò che era già coperto resta coperto quando le parole intorno se ne vanno`() {
        aggancia()
        val annuncio = m(0, "ti mando il codice")
        val codice = m(1, "ZKXW")
        arriva(chat(annuncio, codice), chat(codice, m(2, "fatto?")))
        assertFalse(scritto(), "ZKXW" in scritto())
    }

    @Test
    fun `dopo un riavvio niente si raddoppia, e ciò che è stato tolto non rientra`() = runBlocking<Unit> {
        val messaggi = arrayOf(m(0, "primo"), m(1, "secondo"))
        val avviso = app("Pacco in arrivo", chiave = "pacco")
        val tolta = app("Da dimenticare", chiave = "tolta")
        aggancia(avviso)
        arriva(chat(*messaggi), tolta, app("Letta altrove", chiave = "altrove"))
        registro.giudica(tutte().first().id, Giudizio.DOVEVA_SUONARE)
        registro.togli(listOf(tutte().single { it.testo == "Da dimenticare" }.id))
        val prima = viste()
        ora += 2 * ORA
        registro = nuovo()
        registro.avvio()
        aggancia(avviso, chat(*messaggi), tolta)
        assertEquals(prima.map { it.testo to it.giudizio }, viste().map { it.testo to it.giudizio })
        assertFalse("il testo se n'è andato con lei", "Da dimenticare" in scritto())
        assertEquals("sparita mentre Filo non c'era: non si sa come", Fine.NON_SI_SA to null, viste().single { it.testo == "Letta altrove" }.let { it.fine to it.toltaIl })
        assertEquals("una riga sola nel filo", 1, giorno().size)
        assertEquals("le ritrovate non contano nei tempi", 3L, servizi.archivio.ascolto().tempi().first().single().quante)
    }

    @Test
    fun `aperta, tolta dall'utente o dall'app, e dopo quanto`() {
        aggancia()
        arriva(app("a", chiave = "a"), app("b", chiave = "b"), app("c", chiave = "c"), app("d", chiave = "d"))
        ora += 4 * 60_000
        sparisce("a", REASON_CLICK)
        sparisce("b", REASON_CANCEL)
        sparisce("c", REASON_APP_CANCEL)
        assertEquals(listOf("aperta dopo 4 min", "tolta senza aprirla dopo 4 min", "tolta dall'app dopo 4 min", null), tutte().map { it.comeFinita() })
        assertEquals("chi riapre la stessa ne apre un'altra", 5, runBlocking { ora++; arriva(app("a", chiave = "a")); tutte().size })
    }

    @Test
    fun `un'interruzione si dice con le ore e la causa, e un attimo non lo è`() = runBlocking<Unit> {
        aggancia()
        arriva(app("prima"))
        suspend fun riparti(dopo: Long) {
            ora += dopo
            registro = nuovo()
            registro.avvio()
            aggancia()
        }
        riparti(20_000)
        assertEquals("un attimo per riagganciarsi", emptyList<Causa>(), buchi().map { it.causa })
        fermata = Fermata(ora + 10 * 60_000, Causa.CHIUSO)
        riparti(2 * ORA)
        assertEquals("Non ho visto dalle 9:10 alle 11:00", buchi().single().frase())
        assertEquals("1 notifica: Negozio Finto · non ho visto dalle 9:10 alle 11:00", giorno().single().titolo)
        fermata = null
        acceso = ora + ORA
        riparti(ORA + 60_000)
        assertEquals(Causa.TELEFONO_SPENTO, buchi().last().causa)
        acceso = 0
        registro.spegni()
        ora += ORA
        assertFalse("spento vuol dire spento", runBlocking { arriva(app("non si registra")); "non si registra" in scritto() })
        registro.accendi()
        aggancia()
        assertEquals("Ascolto spento dalle 12:01 alle 13:01", buchi().last().frase())
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.NEGATO
        registro.staccato()
        registro.finito()
        assertEquals(Causa.PERMESSO to null, buchi().last().let { it.causa to it.a })
    }

    @Test
    fun `tolta dal filo la riga del giorno se ne vanno le sue notifiche, e rimessa tornano`() = runBlocking<Unit> {
        aggancia()
        arriva(app("una"), app("due"))
        val evento = servizi.filo.flusso().first().single()
        suspend fun finche(quante: Int) { repeat(200) { registro.finito(); if (viste().size == quante) return; kotlinx.coroutines.delay(10) } }
        servizi.filo.togli(evento.id)
        finche(0)
        assertEquals(0, viste().size)
        suspend fun contate() = servizi.archivio.notifiche().perGiorno().first().map { it.quante }
        assertEquals("sono arrivate lo stesso, e la media non scende", listOf(2), contate())
        servizi.filo.rimetti(evento)
        finche(2)
        assertEquals(listOf("una", "due"), viste().map { it.testo })
        servizi.filo.togli(evento.id)
        finche(0)
        arriva(app("tre"))
        assertEquals("ne nasce una nuova, solo con ciò che arriva dopo", "1 notifica: Negozio Finto", giorno().single().titolo)
        registro = nuovo()
        registro.avvio()
        registro.finito()
        assertFalse(scritto(), "una" in scritto() || "due" in scritto())
        ora += 8 * 24 * ORA
        aggancia()
        assertEquals("dopo una settimana resta solo il conto", listOf("", "", "finta.negozio") to listOf(3), tutte().map { it.pacchetto } to contate())
    }

    @Test
    fun `un'app esclusa non si registra più e le sue vecchie se ne vanno`() = runBlocking<Unit> {
        aggancia()
        arriva(app("gol", pacchetto = "finta.calcetto", app = "Calcetto Finto"), app("resta"))
        assertEquals(1, registro.quanteDi("finta.calcetto"))
        registro.escludi("finta.calcetto")
        arriva(app("altro gol", pacchetto = "finta.calcetto", app = "Calcetto Finto"))
        assertEquals(listOf("resta"), tutte().map { it.testo })
        registro.segnaEsclusa("finta.calcetto", false)
        arriva(app("rimessa", pacchetto = "finta.calcetto", app = "Calcetto Finto"))
        assertEquals(listOf("resta", "rimessa"), tutte().map { it.testo })
    }

    @Test
    fun `quando le regole cambiano si ricopre anche ciò che era già scritto`() = runBlocking<Unit> {
        aggancia()
        // L'app degli SMS scelta sul telefono: gli elenchi non la conoscono, e il ricontrollo deve saperlo da ciò che è arrivato.
        arriva(app("ciao", titolo = "Ugo Inventato", pacchetto = "finta.sms", app = "Messaggi", sms = true))
        servizi.archivio.notifiche().togli(tutte().single().id)
        val giorno = ora.giorno().toString()
        val vecchia = RigaNotifica(chiave = "v", pacchetto = "finta.negozio", app = "Negozio Finto", canale = null, conversazione = null, mittente = null, titolo = "Avviso", testo = "Il codice è 482913", coperta = false, quando = ora, giorno = giorno)
        servizi.archivio.notifiche().aggiungi(vecchia)
        servizi.archivio.notifiche().aggiungi(vecchia.copy(chiave = "w", app = "Banca Finta", testo = "Saldo basso"))
        servizi.archivio.notifiche().aggiungi(vecchia.copy(chiave = "s", pacchetto = "finta.sms", app = "Messaggi", titolo = "InfoIntesa", testo = "Accesso da un nuovo dispositivo"))
        val coperta = "Ritira il pacco alle 18:30 in via Roma, il codice è [codice coperto]"
        servizi.archivio.notifiche().aggiungi(vecchia.copy(chiave = "c", testo = coperta, coperta = true))
        servizi.contesto.getSharedPreferences("ascolto", Context.MODE_PRIVATE).edit().putInt("regole", -1).commit()
        registro = nuovo()
        registro.avvio()
        registro.finito()
        assertEquals(listOf("Il codice è [codice coperto]" to null, null to Riservata.BANCA, null to Riservata.BANCA, coperta to null), tutte().map { it.testo to it.riservata })
    }

    @Test
    fun `la media conta solo i giorni interi e senza ore perse`() {
        val conti = mapOf("2026-03-11" to 5, "2026-03-12" to 60, "2026-03-13" to 40, "2026-03-14" to 3)
        val adesso = LocalDate.of(2026, 3, 15).inizio() + ORA
        val quattordici = LocalDate.of(2026, 3, 14).inizio()
        val buco = red.filo.app.comune.archivio.RigaBuco(da = quattordici + ORA, a = quattordici + 10 * ORA, causa = Causa.CHIUSO)
        assertEquals(50 to 2, mediaAlGiorno(conti, listOf(buco), ora, adesso))
        assertNull("il primo giorno non è finito", mediaAlGiorno(conti, emptyList(), ora, ora + ORA))
    }

    private companion object {
        const val ORA = 3_600_000L
    }
}
