package red.filo.app.aree.mani

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Usa e getta: scrive cosa risponde Filo su schermate verosimili. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class EsploraTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private val bilancia = Bilancia(regole, velo)
    private val fuori = StringBuilder()
    private fun letta(vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo)
    private fun riga(vararg figli: Grezzo) = Grezzo("android.widget.LinearLayout", "$CHAT:id/riga", segni = setOf(Segno.TOCCA), figli = figli.toList())
    private fun icona(d: String?, id: String?) = Grezzo("android.widget.ImageButton", id?.let { "$CHAT:id/$it" }, descrizione = d, segni = setOf(Segno.TOCCA))
    private fun barra(vararg f: Grezzo) = Grezzo("androidx.appcompat.widget.Toolbar", "$CHAT:id/toolbar", figli = f.toList())
    private fun dico(s: String) { fuori.append(s).append('\n') }
    private fun Pesato.detto() = "$peso/$verbo" + (richiesta?.let { " tasto=[${it.tasto}] frase=${it.frase} | testo=${it.testo} | aChi=${it.aChi} | nota=${it.nota}" } ?: " perche=$perche")
    private fun pesa(l: Lettura, quale: (Letto) -> Boolean) = bilancia.pesa(Gesto.Tocca, l.letti.first { it.siPreme && quale(it) }, l).detto()
    private fun chiudi(nome: String) { File("/tmp/claude-0/-home-user-Filo/aa241a8d-38d4-5e04-8bd0-b5ce8e87c98c/scratchpad/$nome.txt").writeText(fuori.toString()) }

    @Test
    fun righe() {
        val posta = listOf(
            "Amazon" to "Il tuo ordine è stato spedito", "Giulia Bruni" to "Ti ho inviato le foto di ieri", "Netflix" to "Il tuo abbonamento si rinnova domani", "Comune" to "Avviso di pagamento TARI",
            "Marco" to "chiama quando puoi", "Mamma" to "Hai eliminato questo messaggio", "Calcetto" to "Luca ha condiviso un post", "Ada" to "arrivo alle 9", "Trenitalia" to "Conferma prenotazione", "Ufficio" to "Invito: riunione lunedì",
            "Anna" to "non sono un robot, giuro", "Piero" to "ho premuto svuota cestino per sbaglio", "Lisa" to "chiamata persa",
            "Dott. Neri" to "Le analisi vanno bene", "Lego" to "Novità di dicembre",
        )
        val l = letta(barra(icona("Menu", "menu"), testo("Posta in arrivo")), elencoCheScorre(*posta.map { (a, b) -> riga(testo(a), testo(b), testo("12:24")) }.toTypedArray()), icona("Scrivi", "scrivi"))
        for ((a, _) in posta) dico("RIGA $a: ${pesa(l) { it.nome.orEmpty().startsWith(a) }}")
        val g = letta(barra(icona("Menu", "menu"), testo("Posta in arrivo")), elencoCheScorre(*posta.map { (a, b) -> Grezzo("android.view.ViewGroup", "$CHAT:id/viewified_conversation_item_view", descrizione = "Non letta, , $a, , $b, , 12:24", segni = setOf(Segno.TOCCA, Segno.LUNGO)) }.toTypedArray()), icona("Scrivi", "scrivi"))
        for ((a, _) in posta) dico("GMAIL $a: ${pesa(g) { a in it.nome.orEmpty() }}")
        for (testoMail in listOf("Ti ho inviato il preventivo, fammi sapere.", "Il pagamento è andato a buon fine, grazie.", "Puoi disdire quando vuoi. Eliminiamo i dati dopo 30 giorni.", "Totale ordine: 23,90 €. Arriva domani.")) {
            val m = letta(barra(icona("Indietro", "back"), icona("Archivia", "archive")), testo("Preventivo"), testo("Giulia Bruni"), testo(testoMail), tasto("Rispondi", "reply"))
            dico("MAIL «$testoMail»: archivia ${pesa(m) { it.nome == "Archivia" }}")
            dico("MAIL «$testoMail»: rispondi ${pesa(m) { it.nome == "Rispondi" }}")
        }
        val c = letta(barra(icona("Indietro", "back"), testo("Giulia Bruni")), elencoCheScorre(testo("in totale fanno 23 €"), testo("ok")), campo("Messaggio", null, "entry"), icona("Allega", "attach"), icona("Emoji", "emoji"), icona("Messaggio vocale", "voice"))
        for (n in listOf("Allega", "Emoji", "Messaggio vocale")) dico("CHAT coi soldi $n: ${pesa(c) { it.nome == n }}")
        val carrello = letta(barra(icona("Indietro", "back"), testo("Carrello")), elencoCheScorre(riga(testo("Latte"), testo("1,20 €")), riga(testo("Pane"), testo("2,00 €"))), testo("Totale 3,20 €"), tasto("Aggiungi una nota", "nota"), tasto("Vai al negozio", "home"), tasto("Continua", "go"))
        for (n in listOf("Latte 1,20 €", "Aggiungi una nota", "Vai al negozio", "Continua")) dico("CARRELLO $n: ${pesa(carrello) { it.nome == n }}")
        chiudi("righe")
    }

    @Test
    fun parole() {
        val gruppi = mapOf(
            "CANCELLA" to listOf("Sposta nel cestino", "Cestina", "Butta via", "Togli", "Move to trash", "Move to bin", "Trash", "Cestino", "Disattiva account", "Lascia il gruppo", "Lascia gruppo", "Esci dal gruppo", "Abbandona gruppo", "Pulisci chat", "Elimina per tutti", "Ripristina", "Azzera", "Termina abbonamento", "Rifiuta", "Clear", "Clear chat", "Annulla ordine", "Annulla corsa", "Smetti di seguire", "Unfriend", "Rimuovi amico", "Sovrascrivi", "Esci senza salvare", "Non salvare", "Segnala"),
            "PUBBLICA" to listOf("Commenta", "Repost", "Ripubblica", "Riposta", "Retweet", "Ritwitta", "La tua storia", "Aggiungi alla storia", "Condividi nella storia", "Mi piace", "Like", "Segui", "Rispondi", "Vota", "Recensisci", "Pubblica recensione", "Go live", "Vai in diretta", "Trasmetti", "Upload", "Carica"),
            "PAGA" to listOf("Fai un'offerta", "Offri", "Investi", "Vendi", "Versa", "Noleggia", "Preordina", "Pre-order", "Acquista con 1 clic", "Buy with 1-Click", "Richiedi corsa", "Conferma corsa", "Conferma UberX", "Attiva", "Inizia la prova gratuita", "Start free trial", "Sostieni", "Sblocca Premium", "Passa a Premium", "Upgrade", "Get Premium", "Aggiungi e paga", "Paga con PayPal", "Conferma e paga", "Ordina ora", "Ordina", "Invia denaro", "Conferma prenotazione", "Firma", "Rent", "Add funds", "Dai la mancia", "Punta", "Gioca", "Al pagamento", "Alla cassa", "Procedi all'acquisto"),
            "MANDA" to listOf("Invia", "Candidati", "Invia candidatura", "Applica", "Apply", "Partecipa", "Accetta invito", "Firma e invia", "Iscriviti", "Registra messaggio vocale", "Messaggio vocale", "Tieni premuto per registrare", "Rispondi", "Send", "Consegna", "Prenota una visita", "Richiedi", "Segnala un problema", "Salva e invia", "Deposita", "Trasmetti", "Aderisci", "Contatta", "Chiedi", "Saluta", "Poke", "Reagisci", "Salva"),
            "CHIAMA" to listOf("Chiama", "Videochiamata", "Avvia videochiamata", "Partecipa alla riunione", "Entra", "Rispondi", "SOS", "Emergenza", "Chiamata di emergenza", "Audio", "Video", "Telefono", "+39 333 1234567", "FaceTime"),
        )
        for ((g, nomi) in gruppi) for (n in nomi) dico("$g «$n»: ${pesa(letta(titolo("Qualcosa"), tasto(n, "t"))) { it.nome == n }.take(60)}")
        chiudi("parole")
    }

    @Test
    fun campi() {
        for (n in listOf("Codice", "Inserisci il codice", "Inserisci codice", "Enter code", "Enter the code", "Codice ricevuto via SMS", "Codice di autenticazione", "Codice di attivazione", "Codice di sblocco", "Codice monouso", "Token", "Codice a 4 cifre", "Inserisci le 4 cifre", "Codice segreto", "Il codice che ti abbiamo mandato", "Codice utente", "Codice cliente", "Codice sconto", "Codice fiscale", "CVV/CVC", "MM/AA", "Data di scadenza", "Scadenza", "Carta", "Numero", "Codice titolare", "Risposta segreta", "Memorable word", "Pass", "Seed", "Secret key", "Chiave di recupero", "Recovery key", "Recovery code", "Codici di backup", "Conto corrente", "Numero conto")) {
            val s = letta(titolo("Accesso"), testo("Ti serve qui sotto"), campo(n, "7741", "x"))
            val c = s.letti.last()
            dico("CAMPO «$n»: segreto=${c.segreto} letto=${c.elemento.valore} scrivo 7741: ${bilancia.pesa(Gesto.Scrivi("7741"), c, s).peso} scrivo girasole: ${bilancia.pesa(Gesto.Scrivi("girasole"), c, s).peso}")
        }
        val s = letta(titolo("Verifica"), testo("Inserisci il codice che ti abbiamo mandato"), campo(null, "7741", "x"))
        dico("SENZA NOME: ${s.letti.last().segreto} ${bilancia.pesa(Gesto.Scrivi("7741"), s.letti.last(), s).detto()}")
        val v = letta(titolo("Giulia"), campo("Messaggio", null, "messaggio"))
        for (t in listOf("il numero d'ordine è 4829137", "il fisso è 051 234567", "chiamami allo 0512345678", "Fattura 2026001234 del 14/12", "ci vediamo al 45, il codice del portone te lo dico dopo", "codice fiscale RSSMRA80A01H501U", "ESTATE20", "il codice sconto è ESTATE20", "passami il pass per le 18:30", "DRESS CODE NERO", "Sono in via Emilia 1200, interno 4", "ho preso 3 punti nel test, 120 pagine", "la prenotazione è XK4T9P", "treno 9612, carrozza 7, posto 14A", "PARTITA IVA 01234567890", "il pin l'ho perso", "ti mando il codice dopo", "totale 1.234,56 euro", "1234567 abitanti", "auguri 2027", "la password te la dico a voce", "ci vediamo alle 9", "ISBN 9788804668237", "tracking 1Z999AA10123456784", "targa AB123CD", "La riunione è il 28122026"))
            dico("SCRIVO «$t»: ${bilancia.pesa(Gesto.Scrivi(t), v.letti.last(), v).peso} → ${velo.su(t)}")
        chiudi("campi")
    }

    @Test
    fun schermate() {
        fun nomi(vararg t: Grezzo) = letta(*t).schermo.elementi.joinToString(" | ") { "${it.nome}${it.valore?.let { v -> "=$v" } ?: ""}" }
        dico("TRENO: " + nomi(titolo("I tuoi viaggi"), testo("Frecciarossa 9612"), testo("Codice prenotazione"), testo("XK4T9P"), testo("Carrozza 7"), testo("Posto 14A"), testo("Partenza 14:30")))
        dico("SPESA: " + nomi(titolo("Carrello"), testo("Codice sconto"), campo("Inserisci", "ESTATE20", "x"), testo("Totale 23,90 €"), testo("1200"), testo("punti")))
        dico("CONTATTO: " + nomi(titolo("Giulia Bruni"), testo("Cellulare"), testo("+39 333 1234567"), testo("Casa"), testo("051 234567"), testo("0512345678")))
        dico("ASL: " + nomi(titolo("Prenotazioni"), testo("Codice ricetta"), testo("Fisioterapia"), testo("204"), testo("Martedì 29 dicembre"), testo("Ore 10:40"), testo("Ticket 36,15 €")))
        dico("PALESTRA: " + nomi(titolo("Pass mensile"), testo("Ingressi"), testo("12"), testo("120"), testo("SCADENZA"), testo("ATTIVO")))
        dico("PACCO: " + nomi(titolo("Spedizione"), testo("Ordine 4829137"), testo("Consegna prevista 29/12")))
        dico("SMS: " + nomi(titolo("Messaggi"), testo("Il tuo codice è 7741. Non condividerlo"), testo("PosteInfo: 48291 e il tuo OTP")))
        dico("NEGOZIO: " + nomi(titolo("Cerca"), testo("Cod. 118204"), testo("Trapano 750 W"), testo("PASTIGLIE"), testo("Codice a barre 8001234567890")))
        dico("CALENDARIO: " + nomi(titolo("Dicembre 2026"), testo("Code review"), testo("1530"), testo("PRANZO"), testo("Pin board")))
        fun chi(vararg t: Grezzo) = letta(*t).let { l -> bilancia.pesa(Gesto.Tocca, l.letti.last(), l).detto() }
        dico("COMMENTI: " + chi(barra(icona("Indietro", "back"), testo("Commenti")), elencoCheScorre(testo("bello!")), campo("Aggiungi un commento…", "bravo", "comment"), tasto("Invia", "send")))
        dico("NUOVO: " + chi(barra(icona("Indietro", "back"), testo("Nuovo messaggio")), campo("Messaggio", "ciao", "compose"), icona("Invia SMS", "send")))
        dico("GRUPPO SCRIVE: " + chi(barra(icona("Indietro", "back"), riga(testo("Calcetto"), testo("Luca, Ada, tu"))), elencoCheScorre(testo("chi viene?")), campo("Messaggio", "io", "entry"), icona("Invia", "send")))
        dico("COMPOSE: " + chi(icona("Indietro", null), riga(testo("Giulia Bruni"), testo("online")), Grezzo("android.view.View", segni = setOf(Segno.SCORRE), figli = listOf(testo("a che ora?"))), Grezzo("android.widget.EditText", null, "arrivo", suggerimento = "Messaggio", segni = setOf(Segno.TOCCA, Segno.SCRIVE)), Grezzo("android.widget.Button", null, descrizione = "Invia", segni = setOf(Segno.TOCCA))))
        dico("AVVISO IN ALTO: " + chi(barra(icona("Indietro", "back"), testo("Connessione in corso…"), testo("Giulia Bruni")), elencoCheScorre(testo("a che ora?")), campo("Messaggio", "io", "entry"), icona("Invia", "send")))
        dico("RISPOSTA CITATA: " + chi(barra(icona("Indietro", "back"), testo("Giulia Bruni")), elencoCheScorre(testo("a che ora?")), testo("Marco Neri"), testo("vieni?"), campo("Messaggio", "sì", "entry"), icona("Invia", "send")))
        dico("CERCA E INVIA: " + chi(barra(icona("Indietro", "back"), testo("Inoltra a…")), campo("Cerca", null, "search"), riga(testo("Giulia Bruni")), riga(testo("Marco Neri")), icona("Invia", "send")))
        dico("BONIFICO TRA IMPORTI: " + chi(titolo("Riepilogo"), testo("Prodotti 20,00 €"), testo("Spedizione 3,90 €"), testo("Totale"), testo("23,90 €"), tasto("Paga", "p")))
        for ((n, a) in listOf("Mooney" to "it.sisalpay.mooney", "SafeInCloud" to "com.safeincloud", "Google Password Manager" to "com.google.android.apps.passwordmanager", "PostePay" to "posteitaliane.posteapp.appostepay", "BANCOMAT Pay" to "it.bancomat.pay", "Microsoft Authenticator" to "com.azure.authenticator", "Telepass" to "com.telepass.app", "IO" to "it.pagopa.io.app", "Banco Alimentare" to "it.bancoalimentare", "Power Bank Info" to "x.y", "Edenred" to "com.edenred", "Splitwise" to "com.Splitwise.SplitwiseMobile", "Trust" to "com.wallet.crypto.trustapp", "WhatsApp" to "com.whatsapp", "Amazon Shopping" to "com.amazon.mShop.android.shopping", "Esselunga" to "com.lynxspa.prontotreno", "Medici di Firenze" to "x.medici", "MyChart" to "epic.mychart.android", "Medicitalia" to "it.medicitalia", "Shell" to "com.shell", "Fastweb" to "com.fastweb", "Poste Italiane" to "posteitaliane.posteapp.appbpol", "Cometa" to "x.y.z", "Sisal" to "it.sisal", "Oura" to "com.ouraring.oura", "Strava" to "com.strava", "Grindr" to "com.grindrapp.android", "Hinge" to "co.hinge.app", "Threema" to "ch.threema.app", "Teams" to "com.microsoft.teams", "Intune" to "com.microsoft.windowsintune.companyportal"))
            dico("APP $n: ${regole.giudica(a, n, "red.filo.app", false, emptyMap())}")
        chiudi("schermate")
    }
}
