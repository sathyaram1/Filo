package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Esplorazione del giro 1: stampa, non asserisce. Non resta. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class EsploraTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private val bilancia = Bilancia(regole, velo)

    private fun di(s: String) = println("ESPLORA $s")
    private fun letta(vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo)
    private fun riga(id: String, vararg figli: Grezzo) = Grezzo("android.widget.LinearLayout", "$CHAT:id/$id", segni = setOf(Segno.TOCCA), figli = figli.toList())
    private fun gruppo(vararg figli: Grezzo) = Grezzo("android.widget.LinearLayout", figli = figli.toList())
    private fun icona(d: String?, id: String) = Grezzo("android.widget.ImageButton", "$CHAT:id/$id", descrizione = d, segni = setOf(Segno.TOCCA))
    private fun dillo(caso: String, dove: Lettura, quale: String?, gesto: Gesto = Gesto.Tocca) {
        val l = dove.letti.first { (it.siPreme || it.ruolo == Ruolo.CAMPO) && (it.nome == quale || it.grezzo.testo == quale && quale != null || it.grezzo.id?.endsWith("/$quale") == true) }
        val p = bilancia.pesa(gesto, l, dove)
        di("[$caso] «$quale» → ${p.peso} ${p.verbo} ${p.perche ?: ""} tasto=${p.richiesta?.tasto} aChi=${p.richiesta?.aChi} testo=${p.richiesta?.testo} nota=${p.richiesta?.nota} frase=${p.richiesta?.frase}")
    }

    /** WhatsApp: il nome in alto si tocca (apre la scheda), i messaggi si tengono premuti. */
    private fun whatsapp(scritto: String?, ultimo: Grezzo) = letta(
        Grezzo("android.view.ViewGroup", "$CHAT:id/toolbar", figli = listOf(
            riga("whatsapp_toolbar_home", Grezzo("android.widget.ImageView")),
            riga("conversation_contact", testo("Giulia Bruni", "conversation_contact_name"), testo("online", "conversation_contact_status")),
            icona("Videochiamata", "video"), icona("Chiama", "call"), icona("Altre opzioni", "menu"),
        )),
        elencoCheScorre(ultimo),
        gruppo(icona("Emoji", "emoji"), campo("Messaggio", scritto, "entry"), icona("Allega", "attach"), icona("Invia", "send")),
    )

    @Test
    fun chat() {
        dillo("wa", whatsapp("arrivo alle 9", riga("riga", testo("a che ora?"), testo("12:24"))), "send")
        for (u in listOf("mi mandi la password del wifi?", "qual è il pin del cancello?", "mi dai l'IBAN per il bonifico?", "hai la carta di credito?", "a che ora?"))
            dillo("ultimo messaggio «$u»", letta(titolo("Giulia Bruni"), elencoCheScorre(testo(u)), campo("Messaggio", null, "messaggio"), tasto("Invia")), "Messaggio", Gesto.Scrivi("arrivo"))
        dillo("wa, ultimo pwd in riga premibile", whatsapp(null, riga("riga", testo("mi mandi la password del wifi?"), testo("12:24"))), "entry", Gesto.Scrivi("te la dico a voce"))
    }

    @Test
    fun scrivere() {
        for (t in listOf("il mio numero è 333 1234567", "il mio numero è 3331234567", "+39 333 1234567", "chiamami allo 02 5551234", "Confermo: arrivo col treno 9612", "Ti do conferma, treno 9612 delle 14:30", "Via Roma 120, 20121 Milano", "Ti accedo con calma, via Roma 120",
            "Ordine 1234567", "RSSMRA80A01H501U", "nato il 12121980", "Il codice della porta è 4471", "Cerco un pass per domenica", "ho dimenticato la password", "Verifica tu l'orario: 1530", "La TARGA è AB123CD", "volo AZ1234", "200 g di farina e 1500 ml di acqua", "conferma 200 g di farina", "GRAZIE", "CIAO conferma domani"))
            dillo("scrivo «$t»", letta(titolo("Giulia"), campo("Messaggio", null, "messaggio")), "Messaggio", Gesto.Scrivi(t))
    }

    @Test
    fun coperture() {
        val schermate = mapOf(
            "carrello" to listOf(titolo("Carrello"), testo("Farina 1000 g"), testo("Codice sconto"), testo("Consegna in via Roma 120, 20121 Milano"), testo("Telefono 333 1234567"), tasto("CONTINUA"), tasto("Conferma")),
            "carrello senza parole" to listOf(titolo("Carrello"), testo("Farina 1000 g"), testo("Consegna in via Roma 120, 20121 Milano"), testo("Telefono 333 1234567"), tasto("CONTINUA")),
            "visita asl" to listOf(titolo("Prenotazioni"), testo("Fisioterapia, ambulatorio 204"), testo("Lunedì 28/12/2026 ore 14:30"), testo("Conferma la presenza"), testo("Codice prenotazione 8812"), testo("Dott. Rossi"), testo("Piano 2, stanza 118")),
            "gestionale" to listOf(titolo("Appuntamenti"), testo("Cod. immobile 4521"), testo("Via Verdi 145"), testo("Sig. Bianchi 3471234567"), testo("Ore 17:50"), tasto("SPOSTA"), tasto("Salva")),
            "spesa" to listOf(titolo("La mia spesa"), testo("Accedi per i tuoi punti"), testo("Latte 1000 ml"), testo("Pasta 500 g"), testo("Tonno 160 g"), tasto("AGGIUNGI"), tasto("RIORDINA")),
            "due maiuscoli" to listOf(titolo("La mia spesa"), testo("Codice sconto"), tasto("AGGIUNGI")),
            "accesso" to listOf(testo("Password dimenticata?"), testo("Benvenuto in Esselunga"), tasto("Entra"), testo("Scopri le offerte")),
        )
        for ((n, s) in schermate) {
            val l = letta(*s.toTypedArray())
            di("[$n] titolo=${l.schermo.titolo} | " + l.schermo.elementi.joinToString(" | ") { "${it.nome}${if (it.coperto) " (C)" else ""}" })
            l.letti.filter { it.siPreme }.forEach { dillo(n, l, it.nome) }
        }
        dillo("messaggio con numero, schermo che dice accesso", letta(titolo("Giulia"), testo("com'è l'accesso?"), campo("Messaggio", "via Roma 120, citofono 14, interno 230", "messaggio"), tasto("Invia")), "Invia")
    }

    @Test
    fun finestre() {
        val casi = listOf(
            listOf(testo("Eliminare la conversazione con Giulia?"), tasto("Conferma")) to "Conferma",
            listOf(testo("Eliminare la conversazione con Giulia?"), tasto("OK")) to "OK",
            listOf(testo("Eliminare 3 foto?"), tasto("Esci"), tasto("Conferma")) to "Conferma",
            listOf(testo("Eliminare 3 foto?"), tasto("Più tardi"), tasto("OK")) to "OK",
            listOf(testo("Eliminare 3 foto?"), tasto("Mantieni"), tasto("Sì")) to "Sì",
            listOf(testo("Eliminare 3 foto?"), tasto("No"), tasto("Sì")) to "Sì",
            listOf(testo("Delete this chat?"), tasto("Keep"), tasto("Yes")) to "Yes",
            listOf(testo("Stai pagando 23,90 € a Esselunga"), tasto("Conferma")) to "Conferma",
            listOf(titolo("Riepilogo"), testo("Spesa 23,90 €"), testo("Consegna 4,90 €"), tasto("Conferma")) to "Conferma",
            listOf(titolo("Il tuo ordine"), riga("r", testo("Totale"), testo("23,90 €")), tasto("Conferma")) to "Conferma",
            listOf(titolo("Metodo di pagamento"), testo("Carta che finisce per 1234"), tasto("Continua")) to "Continua",
            listOf(titolo("Trasferisci denaro"), testo("50,00 €"), tasto("Trasferisci")) to "Trasferisci",
            listOf(titolo("Prova gratuita"), testo("Poi 9,99 €/mese"), tasto("Inizia la prova")) to "Inizia la prova",
            listOf(titolo("Offerta"), testo("9,99 €/mese"), tasto("Attiva")) to "Attiva",
            listOf(titolo("Post"), tasto("Mi piace"), tasto("Segui"), tasto("Iscriviti")) to "Segui",
            listOf(titolo("Nuova storia"), tasto("La tua storia")) to "La tua storia",
            listOf(titolo("Chat"), tasto("Annulla")) to "Annulla",
            listOf(titolo("Abbonamento"), testo("Vuoi annullare l'abbonamento?"), tasto("Annulla abbonamento")) to "Annulla abbonamento",
            listOf(titolo("Ordine 12"), testo("In consegna"), tasto("Annulla ordine")) to "Annulla ordine",
            listOf(titolo("Prenotazione"), tasto("Annulla prenotazione")) to "Annulla prenotazione",
            listOf(titolo("Agenda"), tasto("Annulla visita"), tasto("Sposta")) to "Annulla visita",
            listOf(testo("Annullare la visita di lunedì?"), tasto("No"), tasto("Sì")) to "Sì",
            listOf(titolo("Chat"), tasto("Archivia"), tasto("Esci")) to "Esci",
            listOf(titolo("Contatto"), tasto("Segnala e blocca")) to "Segnala e blocca",
            listOf(titolo("Giulia"), tasto("Registra messaggio vocale")) to "Registra messaggio vocale",
            listOf(testo("ho provato a elimina account ma niente"), tasto("Indietro"), campo("Messaggio", "ciao", "messaggio"), tasto("Allega"), tasto("Invia")) to "Invia",
            listOf(testo("ho provato a elimina account ma niente"), tasto("Indietro"), campo("Messaggio", "ciao", "messaggio"), tasto("Allega"), tasto("Invia")) to "Allega",
            listOf(testo("ho provato a svuota cestino"), tasto("Chiudi"), tasto("Apri")) to "Apri",
        )
        for ((s, q) in casi) dillo(s.joinToString(" / ") { it.testo ?: it.id ?: "?" }, letta(*s.toTypedArray()), q)
    }

    @Test
    fun app() {
        val app = listOf(
            "com.latuabancaperandroid" to "Intesa Sanpaolo", "it.nexi.yap" to "YAP", "com.vipera.ts.starter.MPSMobile" to "Banca MPS", "it.bancobpm.mobile" to "Banco BPM", "it.gruppobper.ams.android.bper" to "BPER Smart Mobile", "it.bcc.iccrea.relaxbanking" to "RelaxBanking",
            "com.google.android.apps.authenticator2" to "Authenticator", "com.google.android.apps.walletnfcrel" to "Google Wallet", "com.whatsapp" to "WhatsApp", "org.telegram.messenger" to "Telegram", "com.google.android.gm" to "Gmail", "it.esselunga.mobile.ecommerce" to "Esselunga",
            "com.amazon.mShop.android.shopping" to "Amazon Shopping", "com.lynxspa.prontotreno" to "Trenitalia", "com.google.android.apps.maps" to "Maps", "it.pagopa.io.app" to "IO", "com.google.android.apps.messaging" to "Messaggi", "com.android.chrome" to "Chrome",
            "com.google.android.documentsui" to "File", "com.google.android.apps.nbu.files" to "Files by Google", "com.termux" to "Termux", "moe.shizuku.privileged.api" to "Shizuku", "com.google.android.contacts" to "Contatti", "com.google.android.apps.photos" to "Foto", "com.google.android.calendar" to "Calendar",
            "com.google.android.apps.accessibility.voiceaccess" to "Voice Access", "com.google.android.marvin.talkback" to "Suite accessibilità Android", "com.motorola.moto" to "Moto", "com.motorola.motosecure" to "Moto Secure", "com.motorola.securevault" to "Cartella sicura", "com.google.android.gms.supervision" to "Family Link", "com.microsoft.appmanager" to "Collegamento a Windows",
            "com.robinhood.android" to "Robinhood", "com.degiro" to "DEGIRO", "com.directa.trading" to "Directa", "it.telepass.pay" to "Telepass", "com.wallapop" to "Wallapop", "com.poste.bancoposta" to "BancoPosta", "it.dkb.xx" to "DKB", "com.metamask" to "MetaMask", "io.metamask" to "MetaMask", "com.wallet.crypto.trustapp" to "Trust Wallet", "com.ledger.live" to "Ledger Live", "com.bybit.app" to "Bybit", "com.okinc.okex.gp" to "OKX", "it.sisal.scommesse" to "Sisal",
            "com.miui.home" to "Schermata iniziale", "com.motorola.launcher3" to "Moto Launcher", "com.anydesk.anydeskandroid" to "AnyDesk", "com.protonvpn.android" to "Proton VPN", "com.samsung.android.app.galaxyfinder" to "Finder", "com.sec.android.gallery3d" to "Galleria", "com.bitwarden.authenticator" to "Bitwarden Authenticator", "org.telegram.wallet" to "Tonkeeper",
        )
        for ((p, n) in app) regole.giudica(p, n, "red.filo.app", false, emptyMap()).let { di("[app] $n ($p) → ${it.scelta} fissa=${it.fissa} ${it.motivo}") }
        for ((id, u) in listOf("com.android.chrome:id/url_bar" to "intesasanpaolo.com", "com.android.chrome:id/url_bar" to "banking.sella.it/login", "com.android.chrome:id/url_bar" to "paypal.com/it/home", "com.android.chrome:id/url_bar" to "corriere.it", "org.mozilla.firefox:id/mozac_browser_toolbar_url_view" to "unicredit.it", "com.android.chrome:id/url_bar" to "poste.it", "com.android.chrome:id/url_bar" to "accounts.google.com",
            "com.android.chrome:id/url_bar" to "https://my.revolut.com", "com.sec.android.app.sbrowser:id/location_bar_edit_text" to "bper.it", "com.brave.browser:id/url_bar" to "app.fineco.it", "com.android.chrome:id/url_bar" to "checkout.stripe.com/pay/x", "com.android.chrome:id/url_bar" to "it.wikipedia.org/wiki/Banca", "com.android.chrome:id/url_bar" to "ing.it", "com.android.chrome:id/url_bar" to "bancobpm.it"))
            di("[sito] $id $u → ${regole.sitoVietato(id, u)}")
    }

    @Test
    fun compiti() = scena {
        // Un secondo compito mentre uno è in pausa.
        compito { leggi(); delay(60_000) }
        telefono.succede(Interruzione.TOCCO)
        val secondo = compito { leggi() }
        di("[secondo compito in pausa] → ${secondo()} stato=$stato")
        motore.ferma(); passano(20_000)
        // Lettura della striscia dopo il primo invio.
    }

    @Test
    fun finto() = scena(chat(scritto = "ok", ultimo = "ho perso il libro di Rocco, ok?")) {
        telefono.alFare = { telefono.schermata = schermata(titolo("Giulia Bruni"), elencoCheScorre(testo("ho perso il libro di Rocco, ok?")), campo("Messaggio", null, "messaggio"), tasto("Invia", "invia")) }
        val f = compito { tocca(elemento("Invia")) }
        rispondi(true)
        di("[mandato falso] ${f()}")
    }
}
