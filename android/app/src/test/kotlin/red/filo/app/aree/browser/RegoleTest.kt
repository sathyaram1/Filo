package red.filo.app.aree.browser

import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Le regole che decidono dove si va, cosa parte verso il modello, e cosa un sito non può ottenere. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class RegoleTest {
    @get:Rule
    val cartella = TemporaryFolder()

    @Test
    fun `un indirizzo si apre, il resto si cerca o si chiede`() {
        for ((scritto, atteso) in listOf(
            "affitti.it" to "https://affitti.it/", " «comune.lodi.it/mensa?a=1» " to "https://comune.lodi.it/mensa?a=1", "http://vecchio.it" to "http://vecchio.it/",
            "localhost:8080" to "http://localhost:8080/", "192.168.1.1" to "http://192.168.1.1/", "fritz.box" to "http://fritz.box/", "nas.local/foto" to "http://nas.local/foto",
            "3.50" to null, "caldaia" to null, "rosi caldaie.it" to null, "javascript:alert(1)" to null, "file:///etc/hosts" to null, "intent://x#Intent;end" to null, "" to null,
        )) assertEquals(scritto, atteso, indirizzoScritto(scritto))
        for (domanda in listOf("cosa vuol dire E4", "riassumi", "quanto costa la mensa?", "di chi è questo sito")) assertTrue(domanda, sembraUnaDomanda(domanda))
        for (ricerca in listOf("caldaie rosi", "come", "meteo lodi", "ricetta torta")) assertFalse(ricerca, sembraUnaDomanda(ricerca))
    }

    @Test
    fun `il sito che si legge è quello vero, anche con lettere che sembrano altre e con un nome lunghissimo`() {
        assertEquals("comune.lodi.it", sitoDi("https://www.comune.lodi.it/a?b"))
        assertEquals("xn--pple-43d.com", sitoDi("https://аpple.com/"))
        assertEquals("truffa.ru", sitoDi("https://banca.it@truffa.ru/"))
        val lungo = invito(Come("http://accesso.sicuro.banca.it.pagina-molto-lunga.truffa.ru/"), incognito = false, quante = 30)
        assertTrue(lungo, lungo.length == 30 && lungo.endsWith("truffa.ru"))
        assertEquals("Incognito · Non sicura · a.it", invito(Come("http://a.it/", sicura = false), incognito = true, quante = 40))
        // Una finestra riempita da chi l'ha aperta, e una di cui non si sa.
        assertEquals("Non sicura · Finestra aperta da truffa.ru", invito(Come("", di = "truffa.ru", sicura = false), incognito = false, quante = 50))
        assertEquals("Incognito · Non so di chi è questa pagina", invito(Come("about:blank"), incognito = true, quante = 50))
    }

    @Test
    fun `un link porta a un'altra app, e mai dentro Filo o ai file del telefono`() {
        val nostro = "red.filo.app"
        for (no in listOf(
            "file:///data/data/red.filo.app/databases/filo", "content://red.filo.app/x", "javascript:x()", "data:text/html,x", "filo-evento://1", "intent:#Intent;package=$nostro;end",
            "intent://x#Intent;scheme=content;end", "senza schema",
        )) assertNull(no, versoUnAltraApp(no, nostro))
        assertEquals("la chiamata la fa partire l'utente", Intent.ACTION_DIAL, versoUnAltraApp("tel:0371123", nostro)?.action)
        val scelto = versoUnAltraApp("intent://x#Intent;scheme=paga;component=$nostro/.comune.Segreta;launchFlags=0x3;SEL;component=$nostro/.B;end", nostro)!!
        assertNull(scelto.component)
        assertNull(scelto.selector)
        assertEquals("nessun permesso sui nostri file va con lui", Intent.FLAG_ACTIVITY_NEW_TASK, scelto.flags)
        assertNull(ripiegoDi(versoUnAltraApp("intent://x#Intent;scheme=paga;S.browser_fallback_url=file%3A%2F%2F%2Fx;end", nostro)!!))
    }

    @Test
    fun `un tocco vale per il link toccato e per nessun altro`() {
        assertTrue(stessoLink("0371 123", "tel:0371%20123"))
        assertTrue(stessoLink("+39371", "tel:+39371"))
        assertTrue(stessoLink("a@b.it", "mailto:a@b.it?subject=Ciao"))
        assertTrue(stessoLink("a@b.it?subject=Ciao a tutti", "mailto:a@b.it?subject=Ciao%20a%20tutti"))
        assertTrue(stessoLink("Via Roma 1, Lodi", "geo:0,0?q=Via%20Roma%201%2C%20Lodi"))
        assertFalse(stessoLink("a@b.it", "mailto:altro@b.it?subject=a@b.it"))
        assertTrue(stessoLink("intent://x#Intent;end", "intent://x#Intent;end"))
        assertFalse(stessoLink("https://innocuo.it/", "intent://x#Intent;end"))
        assertFalse(stessoLink(null, "tel:113"))
    }

    @Test
    fun `banche, sanità, password e incognito chiedono prima a ogni livello, il resto secondo il livello`() {
        for (livello in Livello.entries) {
            for (sito in listOf(
                "https://areaclienti.intesasanpaolo.com/x", "https://doctolib.it", "https://www.humanitas.it/referto", "https://www.auslromagna.it/", "https://asl.milano.it./",
                "https://www.ospedaleniguarda.it/", "https://salute.regione.emilia-romagna.it/fse", "https://clinica.example/MyChart/Login",
            )) assertTrue("$livello $sito", chiedePrima(livello, delicata(sito), password = false, incognito = false))
            assertTrue(chiedePrima(livello, null, password = true, incognito = false))
            assertTrue(chiedePrima(livello, null, password = false, incognito = true))
        }
        val posta = delicata("https://mail.google.com/mail")
        assertEquals(listOf(false, true, true), Livello.entries.map { chiedePrima(it, posta, password = false, incognito = false) })
        for (sito in listOf("https://notintesasanpaolo.com", "https://arredosanitari.it", "https://salute.example.com", "https://hospitalityclub.org"))
            assertEquals(sito, listOf(false, false, true), Livello.entries.map { chiedePrima(it, delicata(sito), password = false, incognito = false) })
    }

    @Test
    fun `un numero di carta non esce mai, un altro numero lungo resta`() {
        val via = "[numero di carta tolto]"
        for ((scritto, atteso) in listOf(
            "Carta 4111 1111 1111 1111, ordine 1234567890123" to "Carta $via, ordine 1234567890123",
            // Accanto ha la scadenza, il codice o un altro numero.
            "4111 1111 1111 1111 12/28" to "$via 12/28", "4111 1111 1111 1111 123" to "$via 123", "Carta 1 4111 1111 1111 1111" to "Carta 1 $via",
            "4111.1111.1111.1111" to via, "4111\u00a01111\u00a01111\u00a01111" to via, "4111\n1111\n1111\n1111" to via, "3782 822463 10005" to via, "4111111111111111123" to "${via}123",
            "Ordine 1234 5678 9012 3456" to "Ordine 1234 5678 9012 3456", "+39 02 1234 5678" to "+39 02 1234 5678", "2026-12-14 10:00 2026-12-15" to "2026-12-14 10:00 2026-12-15",
        )) assertEquals(scritto, atteso, senzaCarte(scritto))
    }

    @Test
    fun `password e codici che aprono qualcosa non escono mai, gli altri codici di una pagina sì`() {
        val copertura = Copertura.da(ApplicationProvider.getApplicationContext())
        fun parte(testo: String) = copertura.comeParte("Una pagina", "https://a.it/", testo).substringAfter("\n\n")
        // Finto e composto a pezzi: scritto intero, il controllo dei segreti lo prende per vero e ferma la fusione.
        val finto = listOf("a1b2c3d4", "e5f6", "a7b8c9d0").joinToString("")
        for ((scritto, segreto) in listOf(
            "Il tuo codice di verifica è 482913." to "482913", "Il codice di verifica è 482 913, scade fra 10 minuti" to "482 913", "Your verification code is 482913" to "482913",
            "Ciao Rosa\nEcco il codice per accedere al tuo conto\n\n482913\n\nSe non sei stata tu, ignora questa mail" to "482913", "Codice OTP: 48291" to "48291", "G-482913 è il tuo codice Google" to "482913",
            "PIN della carta 4821" to "4821", "CVV 123" to "123", "Codice di recupero: a1b2-c3d4" to "a1b2-c3d4", "Il codice di accesso è KXRTPL" to "KXRTPL",
            "Password: Girasole!23" to "Girasole!23", "La tua nuova password è girasole" to "girasole", "Password provvisoria\nGira2024sole" to "Gira2024sole", "Utente rosa, password: tulipano, a presto" to "tulipano",
            "Password del wifi casa-Rosa99" to "casa-Rosa99", "Entra da https://banca.it/entra?token=$finto entro domani" to finto.take(12),
            "ftp https://rosa:tulipano9@nas.it/foto" to "tulipano9",
            "gatto luna pane sole mare vento fiume casa ponte libro strada notte" to "gatto luna",
        )) parte(scritto).let { assertFalse("«$scritto» → «$it»", segreto in it) }
        val nellIndirizzo = copertura.comeParte("Codice di verifica 482913", "https://negozio.it/reset?token=$finto", "Scegli")
        assertTrue(nellIndirizzo, "negozio.it" in nellIndirizzo && finto.take(8) !in nellIndirizzo && "482913" !in nellIndirizzo)
        for (resta in listOf(
            "Codice errore E4: manca acqua nel circuito, aprire il rubinetto", "Errore E04 o codice 1234 sul display", "Codice articolo AB1234, 23,90 €", "Il tuo codice fiscale è BRNRSO80A41E648X",
            "Usa il codice ESTATE10 per il 10% di sconto", "Codice sconto: BENVENUTO20", "CAP 26900 Lodi, tel. 0371 123456", "Consegna il 14/12/2026 alle 10:30", "Il modello legge 128.000 token per volta",
            "Come cambio la password? Apri le impostazioni e scegli «Cambia password». La password deve avere almeno 8 caratteri.", "Password dimenticata? Recuperala con la mail.", "Accedi con utente e password",
            "Ordine 20261214 del 14 dicembre, codice cliente 88123", "Vedi https://affitti.it/annuncio/bilocale-in-centro?id=1234&pagina=2 per le foto", "Codice postale 26900", "Your ZIP code is 90210",
            "Codice colore RAL 9010, codice EAN 8001234567890", "Il codice civile, articolo 1571",
        )) assertEquals(resta, parte(resta))
    }

    @Test
    fun `la pubblicità lasciata passare su un sito si ferma da qualunque sua parte`() {
        val siti = Siti(ApplicationProvider.getApplicationContext())
        siti.lasciaPassare("giornale.it", true)
        siti.lasciaPassare("video.giornale.it", false)
        assertEquals(emptySet<String>(), siti.conPubblicita())
    }

    @Test
    fun `la pubblicità si ferma con le liste, e senza rete valgono quelle di prima`() = runBlocking {
        val lista = "0.0.0.0 traccia.net\n||annunci.com^\$third-party\n||solo-qui.com^\$domain=a.it\n||google.com^\n||metrics.giornale.it^\n! commento\n"
        val server = MockWebServer().apply { start(); enqueue(MockResponse.Builder().body(lista).build()); enqueue(MockResponse.Builder().code(404).build()) }
        val file = File(cartella.root, "domini")
        val liste = listOf(server.url("/hosts").toString(), server.url("/sparita").toString())
        Blocco(file, liste = liste).run {
            prepara()
            // Una lista che non arriva più non butta l'altra, e non fa riscaricare a ogni pagina.
            prepara()
            assertEquals(2, server.requestCount)
            assertTrue(ferma("cdn.traccia.net", "giornale.it"))
            assertTrue("una parte del sito che segue ciò che guardi", ferma("metrics.giornale.it", "giornale.it"))
            assertFalse(ferma("foto.giornale.it", "giornale.it"))
            assertTrue(ferma("annunci.com", "giornale.it"))
            assertFalse("chi lo apre apposta lo vede", ferma("annunci.com", "annunci.com"))
            assertFalse(ferma("solo-qui.com", "giornale.it"))
            assertFalse(ferma("maps.google.com", "giornale.it"))
        }
        server.close()
        // La settimana dopo, senza rete.
        Blocco(file, liste = liste, adesso = { System.currentTimeMillis() + 40 * 24 * 3_600_000L }).run { prepara(); assertTrue(ferma("traccia.net", "giornale.it")) }
    }

    @Test
    fun `la risposta porta al passaggio della pagina da cui viene`() {
        val pagina = "Manuale\nErrore E4: manca acqua nel circuito, aprire il rubinetto\nErrore E5: chiamare"
        assertEquals("manca acqua nel circuito", inComune("Vuol dire che MANCA acqua nel circuito.", pagina))
        assertNull(inComune("Non lo so dire", pagina))
    }
}
