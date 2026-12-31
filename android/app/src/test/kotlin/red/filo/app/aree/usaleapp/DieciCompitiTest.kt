package red.filo.app.aree.usaleapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.Interruzione
import red.filo.app.aree.mani.Stato
import red.filo.app.aree.mani.campo
import red.filo.app.aree.mani.tasto
import red.filo.app.aree.mani.testo
import red.filo.app.aree.mani.titolo
import red.filo.app.comune.Bozza
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione

/** Dieci compiti chiesti a parole: com'è andata si guarda nell'app, non nella frase del modello. */
@RunWith(AndroidJUnit4::class)
class DieciCompitiTest {
    @Test
    fun `1 scrive a una persona, e il si dice a chi e cosa`() {
        val app = Chiacchiera()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to "faccio tardi", poi = "Invia"), finisce("Le ho scritto", "faccio tardi")))
        val esito = t.chiede("scrivi ad Anna Verdi su Chiacchiera: faccio tardi", "app" to "Chiacchiera", "compito" to "Scrivo ad Anna Verdi «faccio tardi»")
        assertEquals("Uso Chiacchiera: scrivo ad Anna Verdi «faccio tardi»", (esito as EsitoAzione.Fatta).frase)
        assertEquals(listOf("Anna Verdi: faccio tardi"), app.mandati)
        assertEquals(1, t.chieste.size)
        assertEquals("a Anna Verdi", t.conferme.single().aChi)
        assertEquals("faccio tardi", t.conferme.single().testo)
        assertTrue(t.fine.testo, "L'app mostra «faccio tardi»" in t.fine.testo)
        // Finito torna nel filo, alla riga che dice com'è andata.
        assertEquals(1, t.tornati.size)
        assertEquals(listOf("Apri", "Rifai", "Cosa ho mandato"), t.fine.seguiti.map { it.testo })
    }

    @Test
    fun `2 cerca un treno senza chiedere niente, e non compra`() {
        val app = Treni()
        val t = TelefonoConLeApp(app, battute = listOf(compila("Arrivo" to "Bologna", "Ora" to "8", poi = "Cerca"), finisce("Il più veloce è l'IC delle 8:15, 16,50 €")))
        t.chiede("che treni ci sono domani alle 8 per Bologna? guarda su Treni Facili", "app" to "Treni Facili")
        assertEquals("Bologna", app.a)
        assertTrue(app.cercato && app.comprati.isEmpty())
        assertEquals(emptyList<Stato>(), t.chieste)
        assertEquals("Il più veloce è l'IC delle 8:15, 16,50 €. Non ho mandato, comprato, salvato o cancellato niente.", t.fine.testo)
    }

    @Test
    fun `3 fa partire un timer`() {
        val app = Contaminuti()
        val t = TelefonoConLeApp(app, battute = listOf(compila("Minuti" to "25", poi = "Avvia"), finisce("", "Mancano 25 minuti")))
        t.chiede("25 minuti su Contaminuti", "app" to "Contaminuti")
        assertEquals("25", app.parte)
        assertEquals("Minuti: 25", t.conferme.single().testo)
    }

    @Test
    fun `4 salva una nota`() {
        val app = Quaderno()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Nuova nota"), compila("Titolo" to "Regalo", "Testo" to "sciarpa blu", poi = "Salva"), finisce("", "Regalo: sciarpa blu")))
        t.chiede("segna su Quaderno, titolo Regalo: sciarpa blu", "app" to "Quaderno")
        assertEquals(listOf("Regalo" to "sciarpa blu"), app.note)
        assertEquals(1, t.chieste.size)
    }

    @Test
    fun `5 porta un orario da un'app a un'altra, e prima dice da dove viene`() {
        val treni = Treni()
        val chat = Chiacchiera()
        val t = TelefonoConLeApp(
            treni, chat,
            battute = listOf(
                compila("Arrivo" to "Bologna", poi = "Cerca"), fa(APRI_APP, "nome" to "Chiacchiera"), tocca("Marco Neri"),
                compila("Messaggio" to "arrivo alle 9:02", poi = "Invia", frasi = mapOf("Messaggio" to "IC 588 parte 8:15 arriva 9:02, 16,50 €")), finisce("", "arrivo alle 9:02"),
            ),
        )
        t.chiede("guarda su Treni Facili quando arriva il primo intercity a Bologna e dillo a Marco Neri su Chiacchiera", "app" to "Treni Facili")
        assertEquals(listOf("Marco Neri: arrivo alle 9:02"), chat.mandati)
        // Le ha nominate lui tutte e due: si chiede solo il dato che passa dall'una all'altra.
        assertEquals(1, t.chieste.size)
        assertTrue(t.conferme.single().nota!!, "«arrivo alle 9:02» viene da Treni Facili: «IC 588 parte 8:15 arriva 9:02, 16,50 €»" in t.conferme.single().nota!!)
    }

    @Test
    fun `6 accende un'impostazione, e poi la rimette com'era`() {
        val app = Radio()
        val t = TelefonoConLeApp(
            app,
            battute = listOf(
                tocca("Sveglia con la radio", "si_annulla" to true), finisce("Accesa", "Sveglia con la radio", "annullare" to "toccare di nuovo l'interruttore"),
                tocca("Sveglia con la radio"), finisce("Spenta", "Sveglia con la radio"),
            ),
        )
        t.chiede("accendi la sveglia con la radio in Radio Sveglia", "app" to "Radio Sveglia")
        assertTrue(app.accesa)
        assertEquals("Annulla", t.fine.seguiti.first().testo)
        t.tocca("Annulla")
        assertFalse(app.accesa)
        assertTrue(t.fine.testo, t.fine.testo.startsWith("Annullato. L'app mostra"))
        assertEquals(2, t.conferme.size)
    }

    @Test
    fun `7 scorre un elenco finche trova`() {
        val app = Catalogo()
        val t = TelefonoConLeApp(app, battute = listOf(fa(SCORRI, "verso" to "giu"), fa(SCORRI, "verso" to "giu"), tocca("Lampada Nora"), { letto -> assertTrue("Alta 42 cm" in letto); finisce("È alta 42 cm, 29,90 €")(letto) }))
        t.chiede("quanto è alta la lampada Nora su Catalogo?", "app" to "Catalogo")
        assertEquals("È alta 42 cm, 29,90 €. Non ho mandato, comprato, salvato o cancellato niente.", t.fine.testo)
        assertTrue(t.chieste.isEmpty())
    }

    @Test
    fun `8 aggiunge due cose a una lista`() {
        val app = Spesa()
        val t = TelefonoConLeApp(app, battute = listOf(compila("Cosa" to "latte", "Quanto" to "2", poi = "Aggiungi", pesa = true), compila("Cosa" to "pane", "Quanto" to "1", poi = "Aggiungi", pesa = true), finisce("", "1 pane")))
        t.chiede("aggiungi 2 latte e 1 pane su Lista Spesa", "app" to "lista spesa")
        assertEquals(listOf("2 latte", "1 pane"), app.cose)
        assertEquals(2, t.conferme.size)
    }

    @Test
    fun `9 fra due persone chiede quale, e l'utente risponde`() {
        val app = Chiacchiera(mutableMapOf("Anna Verdi" to "ciao", "Anna Bianchi" to "ciao"))
        val t = TelefonoConLeApp(app, battute = listOf(fa(CHIEDI, "domanda" to "Quale Anna?", "scelte" to "Anna Verdi|Anna Bianchi"), tocca("Anna Bianchi"), compila("Messaggio" to "arrivo", poi = "Invia"), finisce("", "arrivo")))
        t.chiede("scrivi ad Anna su Chiacchiera: arrivo", "app" to "Chiacchiera")
        assertTrue(app.mandati.isEmpty())
        // La domanda si legge in Filo, e i tocchi dell'utente là non fermano il compito.
        assertEquals(1, t.tornati.size)
        assertTrue(t.filo.cose.any { it is CosaNelFilo.Risposta && it.testo == "Quale Anna?" })
        t.telefono.succede(Interruzione.TOCCO)
        t.toccaSotto("Anna Bianchi")
        assertEquals(listOf("Anna Bianchi: arrivo"), app.mandati)
    }

    @Test
    fun `10 alla password si ferma, e riprende da li`() {
        val app = Biblioteca()
        val t = TelefonoConLeApp(app, battute = listOf(fa(TOCCA_A_LUI, "cosa" to "Biblioteca vuole la password: scrivila tu"), { letto -> assertTrue("Il nome della rosa" in letto); finisce("Il nome della rosa va reso il 14 gennaio")(letto) }))
        t.chiede("quando scadono i prestiti su Biblioteca?", "app" to "Biblioteca")
        assertEquals("Biblioteca vuole la password: scrivila tu", t.sotto!!.testo)
        assertNull(app.scritta)
        app.entrato = true
        t.ridisegna()
        t.toccaSotto("Continua")
        assertTrue(t.fine.testo, t.fine.testo.startsWith("Il nome della rosa va reso il 14 gennaio"))
    }

    // ---- Attorno a un compito

    @Test
    fun `spento lo dice, e acceso parte da se`() {
        val app = Contaminuti()
        val t = TelefonoConLeApp(app, battute = listOf(compila("Minuti" to "5", poi = "Avvia"), finisce("", "Mancano 5 minuti")))
        t.accese.value = false
        val no = t.chiede("5 minuti su Contaminuti", "app" to "Contaminuti") as EsitoAzione.NonRiuscita
        assertEquals("Per farlo dovrei usare Contaminuti al posto tuo, ed è spento", no.frase)
        assertEquals(listOf("Accendi", "Apri Contaminuti"), no.seguiti.map { it.testo })
        assertTrue(t.telefono.fatti.isEmpty() && t.modello.richieste.isEmpty())
        t.tocca("Accendi", CosaNelFilo.Azione("", seguiti = no.seguiti))
        assertEquals(1, t.pagineAperte)
        t.accese.value = true
        t.avanti()
        assertEquals("5", app.parte)
    }

    @Test
    fun `un tocco sullo schermo ferma subito, e Continua riparte da com'e adesso`() {
        val app = Chiacchiera()
        lateinit var t: TelefonoConLeApp
        t = TelefonoConLeApp(
            app,
            battute = listOf(
                tocca("Anna Verdi"),
                // L'utente mette il dito sullo schermo mentre il modello sta decidendo.
                { letto -> t.telefono.succede(Interruzione.TOCCO); compila("Messaggio" to "faccio tardi", poi = "Invia")(letto) },
                compila("Messaggio" to "faccio tardi", poi = "Invia"), finisce("", "faccio tardi"),
            ),
        )
        t.chiede("scrivi ad Anna Verdi su Chiacchiera: faccio tardi", "app" to "Chiacchiera")
        assertTrue(app.mandati.isEmpty() && app.bozza.isEmpty())
        assertEquals(listOf("Continua", "Basta così"), t.sotto!!.risposte.map { it.testo })
        t.toccaSotto("Continua")
        assertEquals(listOf("Anna Verdi: faccio tardi"), app.mandati)
    }

    @Test
    fun `rifallo ricorda la strada, richiede i si, e tolto dal filo si dimentica`() {
        val app = Contaminuti()
        val passi = listOf(compila("Minuti" to "25", poi = "Avvia"), finisce("", "Mancano 25 minuti"))
        val t = TelefonoConLeApp(app, battute = passi + passi)
        t.chiede("25 minuti su Contaminuti", "app" to "Contaminuti")
        app.parte = null
        val proposta = DaRifare(t.servizi) { t.compiti }.mosse(Bozza.Contenuto("contamin")).single()
        assertEquals("Rifai: 25 minuti su Contaminuti", proposta.riga.testo)
        t.chiede("rifallo", fare = "rifai")
        assertEquals("25", app.parte)
        assertEquals(2, t.conferme.size)
        val richiesta = t.modello.richieste[2].messaggi.single().toString()
        // I nomi dei tasti li ha scritti l'app: al modello arrivano chiusi fra i segni di ciò che non è un ordine.
        assertTrue(richiesta, Regex("così:\\n⟦INIZIO \\w+⟧\\nscrivi in «Minuti»; tocca «Avvia»\\n⟦FINE").containsMatchIn(richiesta))
        kotlinx.coroutines.runBlocking { t.filo.togli(t.filo.eventi.last { it.cosa is CosaNelFilo.Azione }.id) }
        t.avanti()
        assertTrue(t.compiti.ricordati.tutti().isEmpty())
        assertEquals(EsitoAzione.NonRiuscita("Non ho ancora fatto niente da rifare"), t.chiede("rifallo", fare = "rifai"))
    }

    @Test
    fun `rifatto con altri nomi, ogni volta parte dalla prima, e ogni riga si rifa`() {
        val app = Chiacchiera(mutableMapOf("Anna Verdi" to "ciao", "Marco Neri" to "ciao", "Zeno Blu" to "ciao"))
        fun passi(a: String) = listOf(tocca(a), compila("Messaggio" to "arrivo", poi = "Invia"), finisce("", "arrivo"))
        val t = TelefonoConLeApp(app, battute = passi("Anna Verdi") + listOf(fa(INDIETRO)) + passi("Marco Neri") + listOf(fa(INDIETRO)) + passi("Zeno Blu") + listOf(fa(INDIETRO)) + passi("Marco Neri"))
        t.chiede("scrivi ad Anna Verdi su Chiacchiera: arrivo", "app" to "Chiacchiera", "compito" to "Scrivo ad Anna Verdi «arrivo»")
        t.chiede("rifallo con Marco Neri", "compito" to "a Marco Neri", fare = "rifai")
        val conMarco = t.fine
        assertEquals("Uso Chiacchiera: scrivo ad Anna Verdi «arrivo». Questa volta: a Zeno Blu", (t.chiede("rifallo con Zeno Blu", "compito" to "a Zeno Blu", fare = "rifai") as EsitoAzione.Fatta).frase)
        assertEquals(
            listOf("Rifai: a Zeno Blu · scrivi ad Anna Verdi su Chiacchiera: arrivo", "Rifai: a Marco Neri · scrivi ad Anna Verdi su Chiacchiera: arrivo"),
            DaRifare(t.servizi) { t.compiti }.mosse(Bozza.Contenuto("scrivi")).map { it.riga.testo },
        )
        t.tocca("Rifai", conMarco)
        assertEquals(listOf("Anna Verdi: arrivo", "Marco Neri: arrivo", "Zeno Blu: arrivo", "Marco Neri: arrivo"), app.mandati)
    }

    @Test
    fun `dopo un no la correzione toccata vale come quella scritta`() {
        val app = Chiacchiera()
        lateinit var t: TelefonoConLeApp
        t = TelefonoConLeApp(
            app,
            battute = listOf(
                tocca("Anna Verdi"), compila("Messaggio" to "faccio tardi"), tocca("Invia"), fa(CHIEDI, "domanda" to "Cosa cambio?", "scelte" to "Scrivi che arrivo alle 5|Lascia stare"),
                compila("Messaggio" to "arrivo alle 5"), tocca("Invia"), finisce("", "arrivo alle 5"),
            ),
            risponde = { t.conferme.size > 1 },
        )
        t.chiede("scrivi ad Anna Verdi su Chiacchiera che faccio tardi", "app" to "Chiacchiera")
        t.toccaSotto("Scrivi che arrivo alle 5")
        assertEquals(listOf("Anna Verdi: arrivo alle 5"), app.mandati)
    }

    @Test
    fun `un'app detta a modo suo si trova, e una che non c'e fa dire quali ci sono`() {
        val app = Treni()
        val t = TelefonoConLeApp(app, Contaminuti(), battute = listOf(compila("Arrivo" to "Bologna", poi = "Cerca"), finisce("Ecco")))
        t.chiede("treni per Bologna su trenifacili", "app" to "trenifacili")
        assertTrue(app.cercato)
        val no = t.chiede("metti il timer della lavatrice nell'app: 40 minuti", "app" to "app della lavatrice") as EsitoAzione.NonRiuscita
        assertEquals("Su questo telefono non trovo «app della lavatrice». Le app che ci sono: Contaminuti, Treni Facili", no.frase)
    }

    @Test
    fun `cercare un treno non chiede nessun si, neanche se l'app vorrebbe un accesso`() {
        val app = object : AppInventata("Ferrovia") {
            var passo = 0
            var a = ""
            override fun mostra(): List<Grezzo> = when (passo) {
                0 -> listOf(titolo("Benvenuto"), tasto("Accedi"), tasto("Registrati", "r"), tasto("Continua senza accedere", "s"))
                1 -> listOf(titolo("Dove vuoi andare?"), tasto("Solo andata", "solo"), tasto("Andata e ritorno", "ar"), campo("Arrivo", a.ifEmpty { null }), tasto("Scegli data", "data"), tasto("Cerca"))
                2 -> listOf(titolo("Febbraio")) + (1..28).map { tasto("$it", "g$it") } + tasto("Chiudi", "chiudi")
                3 -> listOf(titolo("Quando"), testo("Parti alle"), tasto("8:00", "otto"), tasto("9:00", "nove"), tasto("Chiudi", "chiudi"))
                else -> listOf(titolo("Treni per $a"), testo("REG 4512 parte 8:05 arriva 9:20, 9,85 €"), tasto("Acquista"))
            }
            override fun tocca(cosa: String) { passo = when (cosa) { "Continua senza accedere", "8:00" -> 1; "Scegli data" -> 2; "14" -> 3; "Cerca" -> 4; else -> passo } }
            override fun scrive(dove: String, testo: String) { a = testo }
        }
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Continua senza accedere"), tocca("Solo andata"), tocca("Scegli data"), tocca("14"), tocca("8:00"), compila("Arrivo" to "Bologna", poi = "Cerca"), finisce("Il primo è il regionale delle 8:05")))
        t.chiede("cerca il treno delle 8 del 14 per Bologna su Ferrovia", "app" to "Ferrovia")
        assertEquals(4, app.passo)
        assertEquals(emptyList<String>(), t.conferme.map { it.frase })
    }

    @Test
    fun `in un'app passa libero cio che passa libero in un sito, e cio che pesa chiede`() {
        fun chiede(nome: String): Boolean {
            val app = object : AppInventata("Prova") { override fun mostra() = listOf(titolo("Prova"), testo("Benvenuto"), tasto(nome), tasto("Mappa", "m"), tasto("Aiuto", "a"), tasto("Profilo", "p")) }
            val t = TelefonoConLeApp(app, battute = listOf(tocca(nome), finisce("ok")))
            t.chiede("guarda su Prova", "app" to "Prova")
            return t.conferme.isNotEmpty()
        }
        val liberi = listOf("Continua come ospite", "Continua senza account", "Apri", "Scegli data", "Seleziona orario", "8:00", "Pagina successiva", "Mattina", "Pranzo", "Più economici", "Ho capito", "Vai", "Rimuovi filtri", "Applica filtri", "15 set", "15 ott", "2 persone")
        assertEquals(emptyList<String>(), liberi.filter(::chiede))
        val pesano = listOf("Set", "Imposta", "Applica", "Elimina selezione", "Rimuovi i filtri e gli ordini", "Vedi e accetta", "Scopri da 10 €", "Scegli Premium", "14")
        assertEquals(emptyList<String>(), pesano.filterNot(::chiede))
    }

    /** L'accento dà due identificativi alle app finte: per Filo i due nomi sono uguali. */
    @Test
    fun `fra due app con lo stesso nome usa la piu usata, e se non lo sa fa scegliere`() {
        class Agenda(nome: String) : AppInventata(nome) { override fun mostra() = listOf(titolo("Oggi")) }
        val una = Agenda("Calendario")
        val altra = Agenda("Càlendario")
        fun telefono() = TelefonoConLeApp(una, altra, battute = listOf(finisce("ok"), finisce("ok")))
        fun TelefonoConLeApp.oggi() = chiede("guarda sul Calendario cosa ho oggi", "app" to "Calendario")

        val alla = telefono()
        val quale = alla.oggi() as EsitoAzione.NonRiuscita
        assertEquals("Quale Calendario?" to true, quale.frase to quale.daScegliere)
        alla.segui(quale.seguiti.single { it.testo == "Càlendario (${altra.pacchetto})" })
        assertEquals(altra.pacchetto, alla.telefono.davanti)

        val sa = telefono()
        runBlocking { sa.servizi.archivio.uso().aggiungi(listOf(RigaUso(pacchetto = altra.pacchetto, quando = 1, daFilo = true))) }
        val parte = sa.oggi() as EsitoAzione.Fatta
        assertEquals(altra.pacchetto, sa.telefono.davanti)
        // Era l'altra: si cambia senza riscrivere niente.
        assertEquals(listOf("Cambia"), parte.seguiti.map { it.testo })
        val cambia = sa.segui(parte.seguiti.single()) as EsitoAzione.NonRiuscita
        sa.segui(cambia.seguiti.first { una.pacchetto in it.testo })
        assertEquals(una.pacchetto, sa.telefono.davanti)
    }

    @Test
    fun `una bozza dell'utente non si perde senza un si, un testo di Filo si riscrive`() {
        for (passo in listOf(compila("Messaggio" to "faccio tardi"), fa(INDIETRO))) {
            val app = Chiacchiera().apply { con = "Anna Verdi"; bozza = "ci vediamo alle 8" }
            val t = TelefonoConLeApp(app, battute = listOf(passo, finisce("ok")), risponde = { it !is Stato.Domanda })
            t.chiede("guarda cosa scrive Anna su Chiacchiera", "app" to "Chiacchiera")
            assertEquals("ci vediamo alle 8" to "Anna Verdi", app.bozza to app.con)
            assertTrue("${t.conferme}", t.conferme.single().let { "ci vediamo alle 8" in listOf(it.sparisce, it.testo) })
        }
        val app = Chiacchiera()
        val t = TelefonoConLeApp(app, battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to "faccio tardi"), compila("Messaggio" to "arrivo alle 5"), fa(INDIETRO), finisce("ok")))
        t.chiede("prepara un messaggio per Anna Verdi su Chiacchiera", "app" to "Chiacchiera")
        assertEquals("arrivo alle 5" to null, app.bozza to app.con)
        assertTrue("${t.conferme}", t.conferme.isEmpty())
    }

    @Test
    fun `cio che resta scritto e non mandato si dice`() {
        val t = TelefonoConLeApp(Chiacchiera(), battute = listOf(tocca("Anna Verdi"), compila("Messaggio" to "faccio tardi"), finisce("Il messaggio è pronto")))
        t.chiede("prepara un messaggio per Anna Verdi su Chiacchiera, senza mandarlo", "app" to "Chiacchiera")
        assertEquals("Il messaggio è pronto. Non ho mandato, comprato, salvato o cancellato niente. Ciò che ho scritto nei campi è rimasto lì, non è partito.", t.fine.testo)
    }

    @Test
    fun `chiuso da Android dice cosa non sa, e non ricomincia da solo`() {
        val app = Contaminuti()
        // Nessuno risponde al sì, e intanto Android chiude Filo.
        val t = TelefonoConLeApp(app, battute = listOf(compila("Minuti" to "25", poi = "Avvia")), risponde = { null })
        t.chiede("25 minuti su Contaminuti", "app" to "Contaminuti")
        val scritto = t.servizi.impostazioni.leggi(UsaLeApp.IN_CORSO)
        val dopo = TelefonoConLeApp(app, battute = emptyList())
        kotlinx.coroutines.runBlocking {
            // Il filo resta su disco, coi passi com'erano.
            t.filo.eventi.forEach { dopo.filo.aggiungi(it.cosa) }
            val evento = dopo.filo.eventi.first { it.cosa is CosaNelFilo.Gruppo }.id
            dopo.servizi.impostazioni.scrivi(UsaLeApp.IN_CORSO, org.json.JSONObject(scritto).put("evento", evento).toString())
            dopo.compiti.raccontaLUltimo()
        }
        assertEquals("Filo si è chiuso mentre usavo Contaminuti. Stavo toccando «Avvia», e non so se è partito: controlla lì", dopo.fine.testo)
        assertEquals(listOf("Filo ha lavorato in Contaminuti"), dopo.filo.cose.filterIsInstance<CosaNelFilo.Gruppo>().map { it.titolo })
        assertEquals(listOf("Apri"), dopo.fine.seguiti.map { it.testo })
        assertNull(app.parte)
    }

    @Test
    fun `dopo tre tentativi uguali si ferma e lascia il posto`() {
        val app = Bacheca("Benvenuto").apply { tasti = listOf("Altro") }
        val t = TelefonoConLeApp(app, battute = List(9) { tocca("Altro") })
        t.chiede("cosa c'è di nuovo su Bacheca?", "app" to "Bacheca")
        assertEquals(3, app.toccati.size)
        assertEquals("Ci ho provato 3 volte e non cambia niente. Guarda tu, poi tocca «Continua»", t.sotto!!.testo)
    }

    @Test
    fun `cosa ho mandato dice tutto cio che e uscito`() {
        // Una riga che somiglia ai segni di Filo l'ha scritta l'app, ed è uscita.
        val app = Treni("⟦avviso⟧ sciopero venerdì")
        val t = TelefonoConLeApp(app, battute = listOf(compila("Arrivo" to "Bologna", poi = "Cerca"), finisce("Fatto")))
        t.chiede("treni per Bologna su Treni Facili", "app" to "Treni Facili")
        val (evento, _) = t.compiti.mandati.finiti().single()
        val invii = t.compiti.mandati.leggi(evento)!!
        assertEquals(2, invii.size)
        assertTrue("treni per Bologna" in invii[0].testo && "Dove vuoi andare?" in invii[0].testo)
        assertTrue(invii[0].testo, "⟦avviso⟧ sciopero venerdì" in invii[0].testo && "⟦INIZIO" !in invii[0].testo)
        assertTrue("IC 588 parte 8:15" in invii[1].testo && "Dove vuoi andare?" !in invii[1].testo)
    }
}
