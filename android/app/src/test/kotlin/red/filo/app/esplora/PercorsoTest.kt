package red.filo.app.esplora

import android.content.Intent
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.chiedi.CHIAVE
import red.filo.app.aree.chiedi.ServerFinto
import red.filo.app.aree.chiedi.TETTO
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.ferma

@RunWith(AndroidJUnit4::class)
@Config(application = FiloIntero::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class PercorsoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val d by lazy { Dito(schermo) }

    @After
    fun fine() { d.app.ferma(); d.app.server.close() }

    /** Il telefono di chi ha finito il primo avvio. */
    private fun Dito.pronto() {
        app.daiUso(); app.daiNotifiche()
        servizi.impostazioni.scrivi(CHIAVE, "chiusa:" + ServerFinto.BUONA.reversed())
        runBlocking { app.notifiche() }
        esci(); rientra()
        aspetta("WhatsApp"); viaDi("Fai di Filo la casa")
        gira(800)
    }

    @Test
    fun `a primo avvio completo`() = with(d) {
        aspetta("Incolla la chiave"); guarda("appena aperto")
        tocca("Incolla la chiave"); guarda("niente di copiato")
        app.copia("sk-ant-sbagliata"); tocca("Incolla la chiave"); gira(800); guarda("chiave sbagliata")
        app.copia(ServerFinto.BUONA)
        tocca("Incolla la chiave"); guarda("chiave incollata"); gira(6_000); guarda("dopo la conferma")
        tocca("quali app usi"); guarda("guida uso"); tocca("Apri"); guarda("pagina di Android"); app.daiUso(); torna(); guarda("uso dato"); gira(6_000); guarda("poi")
        tocca("notifiche"); guarda("guida notifiche"); tocca("Apri"); guarda("pagina notifiche"); torna(); guarda("tornato senza darlo"); app.daiNotifiche(); esci(); rientra(); guarda("notifiche date"); gira(6_000); guarda("poi la casa")
        tocca("Fai di Filo la casa"); guarda("ruolo casa")
    }

    @Test
    fun `b primo avvio rifiutato`() = with(d) {
        for (passo in listOf("Incolla la chiave", "quali app usi", "notifiche", "Fai di Filo la casa")) { aspetta(passo); viaDi(passo); esci(); rientra() }
        guarda("tutti rifiutati")
        scrivi("quanto dista la luna"); guarda("domanda scritta"); tocca("Chiedi a Filo"); gira(1_500); guarda("domanda senza chiave")
        indietro(); guarda("riga senza chiave")
        app.copia(ServerFinto.BUONA); tocca("Per rispondere"); gira(1_500); guarda("incollata dalla riga")
        indietro(); scrivi("impostazioni di filo"); guarda("cerco la pagina"); tocca("Impostazioni di Filo"); guarda("pagina di Filo")
        tocca("Vede quali app usi"); guarda("un passo ritrovato nella pagina")
    }

    @Test
    fun `c la casa e le quattro app`() = with(d) {
        pronto(); guarda("casa pronta")
        premi("WhatsApp"); guarda("menu di WhatsApp"); tocca("Tienila qui"); guarda("tenuta"); tocca("Rimetti"); guarda("rimessa")
        premi("Instagram"); tocca("Non metterla qui"); guarda("tolta Instagram"); tocca("Rimetti"); guarda("rimessa Instagram")
        premi("WhatsApp"); tocca("Informazioni"); guarda("informazioni")
        premi("WhatsApp"); tocca("Disinstalla"); guarda("disinstalla")
        trascina("Instagram", 255f, 750f); guarda("scambiata col terzo posto")
        trascina("WhatsApp", 200f, 850f); guarda("lasciata sulla barra")
        indietro(); indietro(); guarda("indietro")
        tocca("Chrome"); guarda("aperta Chrome")
        scorri(0.4f, 0.9f); guarda("giù: il filo"); indietro(); guarda("indietro dal filo")
        scorri(0.7f, 0.3f); guarda("su: tutte le app"); premi("Booking"); guarda("menu di un'app dell'elenco"); indietro(); indietro(); guarda("di nuovo casa")
        premiIlVuoto(); guarda("pressione lunga sul vuoto")
    }

    @Test
    fun `d la barra e la ricerca`() = with(d) {
        pronto()
        app.copia("Che tempo fa a Bologna?"); premi("Scrivi a Filo"); guarda("menu della barra"); tocca("Incolla e chiedi"); guarda("incollato"); servizi.bozza.scrivi("")
        indietro(); indietro(); toccaBarra(); guarda("barra vuota toccata"); tocca("Tutte le app"); guarda("tutte le app"); indietro()
        scrivi("whats"); guarda("whats"); premi("WhatsApp"); guarda("menu del risultato"); tocca("Non mostrarlo"); guarda("nascosto")
        scrivi("esposito"); guarda("un nome senza rubrica"); tocca("Cerca anche fra le persone"); rispondi(true); gira(1_500); guarda("brnui con la rubrica")
        scrivi("brnui"); guarda("brnui"); scrivi("bruni"); guarda("bruni"); premi("Giulia Bruni"); guarda("menu della persona"); tocca("Chiama"); guarda("chiama")
        tocca("Giulia Bruni"); guarda("aperta la persona"); esci(); rientra(); guarda("tornato: la parola c'è ancora")
        scrivi("fotoc"); invia(); guarda("invio apre")
        scrivi("wifi"); guarda("wifi"); scrivi("a"); guarda("una lettera"); scrivi("😀"); guarda("emoji"); scrivi("   "); guarda("spazi")
        scrivi("ricordami di chiamare la"); casa(); guarda("tasto casa con una frase a metà"); toccaBarra(); guarda("la frase è la prima"); premi("ricordami"); guarda("menu della frase")
    }

    @Test
    fun `e le domande e il filo`() = with(d) {
        pronto()
        app.server.poi(ServerFinto.pezzi(ServerFinto.parole("La Luna dista ", "in media **384.400 km** dalla Terra.\n\nCi vogliono 1,3 secondi luce.")))
        scrivi("quanto dista la luna"); premi("Chiedi a Filo"); guarda("menu dei modelli"); indietro(); invia(); gira(1_500); guarda("risposta")
        premi("La Luna dista"); guarda("menu della risposta"); tocca("Togli dal filo"); guarda("tolta"); tocca("Rimetti"); tocca("Annulla"); guarda("rimessa")
        trascina("La Luna dista", 200f, 850f); guarda("risposta sulla barra"); servizi.bozza.prendiTutto(); indietro()
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.READ_CONTACTS); esci(); rientra()
        red.filo.app.aree.azioni.RubricaDiProva.con(red.filo.app.aree.azioni.RubricaDiProva.Riga("Giulia Bruni", "+393330000042"), red.filo.app.aree.azioni.RubricaDiProva.Riga("Mario Bruni", "+393330000043"))
        app.server.poi(ServerFinto.pezzi(ServerFinto.azione("prepara_messaggio", mapOf("persona" to "Giulia Bruni","testo" to "Faccio tardi, arrivo alle 8")), perche = "tool_use"))
        scrivi("scrivi a Giulia Bruni che faccio tardi"); invia(); gira(2_000); guarda("messaggio preparato")
        scrivi("timer 10 minuti"); invia(); gira(1_000); guarda("timer")
        scrivi("sveglia domani alle 7"); invia(); gira(1_000); guarda("sveglia"); tocca("sveglia"); guarda("tocco su un'azione")
        tocca("notifiche, fra cui"); guarda("elenco del giorno"); vai("Pacco in arrivo"); guarda("elenco in fondo"); premi("Pacco in arrivo"); guarda("menu di una notifica"); indietro(); vai("banca"); premi("banca"); guarda("menu della banca")
    }

    @Test
    fun `f gli stati`() = with(d) {
        pronto()
        app.server.rete = false
        scrivi("quale affitto conviene fra i due"); invia(); gira(1_500); guarda("senza rete"); premi("quale affitto"); guarda("menu della domanda ferma"); indietro()
        scrivi("timer 5 minuti"); invia(); gira(800); guarda("timer senza rete")
        app.server.rete = true; runBlocking { app.rete.emit(Unit) }; gira(2_000); guarda("torna la rete")
        app.server.poi(ServerFinto.rifiuto(402, "billing_error"))
        scrivi("due"); invia(); gira(1_500); guarda("crediti nel filo"); indietro(); guarda("crediti nella riga"); tocca("Ricarica"); guarda("ricarica")
        scrivi("che cosa vedo da qui"); tocca("Chiedi a Filo"); gira(1_500); indietro(); guarda("i crediti ci sono di nuovo")
        runBlocking { servizi.archivio.spesa().aggiungi(RigaSpesa(quando = System.currentTimeMillis(), modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 16_500_000)) }
        gira(500); guarda("quasi al tetto")
        runBlocking { servizi.archivio.spesa().aggiungi(RigaSpesa(quando = System.currentTimeMillis(), modello = "claude-opus-5-6", perche = "prova", ingresso = 1, uscita = 1, microdollari = 4_000_000)) }
        scrivi("quattro"); invia(); gira(1_500); guarda("tetto nel filo"); indietro(); guarda("tetto nella riga"); premi("Alza"); guarda("perché la vedo"); indietro(); tocca("Alza"); guarda("scelta del tetto"); tocca("50"); guarda("alzato"); indietro(); indietro()
        app.server.buone.clear(); app.server.poi(ServerFinto.rifiuto(401, "authentication_error"))
        scrivi("cinque"); tocca("Chiedi a Filo"); gira(1_500); guarda("chiave rifiutata"); indietro(); guarda("chiave rifiutata nella riga")
        servizi.impostazioni.scrivi(TETTO, 200)
        app.daiNotifiche(false); esci(); rientra(); guarda("permesso tolto")
        app.server.buone += ServerFinto.BUONA; app.copia(ServerFinto.BUONA); tocca("Incolla"); gira(1_000); guarda("e sotto c'è")
        app.daiNotifiche(true); esci(); rientra(); gira(500)
        val ora = System.currentTimeMillis()
        runBlocking { servizi.archivio.ascolto().aggiungi(RigaBuco(da = ora - 14_000_000, a = ora - 600_000, causa = RigaBuco.Causa.CHIUSO)) }
        esci(); rientra(); guarda("chiuso in sottofondo"); tocca("Evita"); guarda("evita"); esci(); rientra(); guarda("evitato"); gira(6_000); guarda("poi")
        scorri(0.4f, 0.9f); guarda("il buco nel filo")
    }

    @Test
    fun `g la pagina di Filo e i dati`() = with(d) {
        pronto()
        servizi.navigazione.apri("pagina_di_filo"); guarda("pagina di Filo")
        for (voce in listOf("Filo è la casa", "Chiave", "Speso questo mese", "Tetto", "Legge le notifiche", "Salva i dati", "Cancella tutto")) { porta(voce); premi(voce); guarda("menu: $voce"); indietro() }
        porta("Salva i dati"); guarda("fondo della pagina"); tocca("Salva i dati"); guarda("salva i dati"); servizi.navigazione.allaBase(); servizi.navigazione.apri("pagina_di_filo")
        gira(500); porta("Cancella tutto"); tocca("Cancella tutto"); guarda("cancella tutto"); servizi.navigazione.allaBase(); servizi.navigazione.apri("pagina_di_filo"); gira(500)
        tocca("Tetto"); guarda("tetto"); indietro(); tocca("Modello"); guarda("modello"); indietro(); guarda("fine")
    }

    @Test
    fun `h chi condivide verso Filo`() = with(d) {
        pronto()
        servizi.bozza.allega(red.filo.app.comune.contratti.Allegato.Link("https://esempio.it/affitto", "Bilocale a Bologna")); guarda("un link nella barra")
        scrivi("conviene?"); guarda("con la domanda"); tocca("Bilocale"); guarda("tocco sull'argomento"); indietro()
        premi("Bilocale"); guarda("menu dell'argomento"); indietro(); invia(); gira(1_500); guarda("mandata")
        println(app.packageManager.queryIntentActivities(Intent(Intent.ACTION_SEND).setType("text/plain"), 0).map { it.activityInfo.name + " " + it.loadLabel(app.packageManager) })
        println(app.packageManager.queryIntentActivities(Intent(Intent.ACTION_PROCESS_TEXT).setType("text/plain"), 0).map { it.activityInfo.name + " " + it.loadLabel(app.packageManager) })
    }
}
