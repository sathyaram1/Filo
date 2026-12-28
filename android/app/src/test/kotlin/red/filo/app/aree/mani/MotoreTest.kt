package red.filo.app.aree.mani

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree

/** Le difese di chi usa le altre app: ognuna di queste prove è rossa se la sua difesa si toglie. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class MotoreTest {
    @Test
    fun `fuori da un compito non legge, e non resta niente di ciò che ha letto`() = scena {
        passano(60_000)
        assertEquals(0, telefono.letture)
        assertFalse(telefono.collegato)

        lateinit var tenuto: Compito
        val visto = compito { tenuto = this; leggi() }
        assertEquals(Esito.FATTO, visto()!!.esito)
        assertFalse(telefono.collegato)
        assertFalse(motore.tieneQualcosa)

        // Chi si è tenuto il compito non ha più niente in mano.
        val letture = telefono.letture
        val dopo = mutableListOf<Risposta>()
        ambito.launch { dopo += tenuto.leggi(); dopo += tenuto.apri(CHAT) }
        passano(5_000)
        assertEquals(listOf(Esito.FERMATO, Esito.FERMATO), dopo.map { it.esito })
        assertEquals(letture, telefono.letture)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `in pausa non legge, e riprende solo con un tocco`() {
        for (cosa in Interruzione.entries) scena {
            val fine = compito { leggi(); delay(5_000); leggi() }
            telefono.succede(cosa)
            val letture = telefono.letture
            passano(60_000)
            assertEquals(cosa.frase, (stato as Stato.Pausa).perche)
            assertEquals(letture, telefono.letture)
            assertFalse("$cosa: la schermata è dimenticata", motore.tieneQualcosa)
            motore.riprendi()
            passano(2_000)
            assertEquals(Esito.FATTO, fine()!!.esito)
        }
    }

    @Test
    fun `lasciato in pausa, dopo dieci minuti il compito finisce`() = scena {
        compito { leggi(); delay(5_000); leggi() }
        telefono.succede(Interruzione.CHIAMATA)
        passano(9 * 60_000)
        assertTrue(stato is Stato.Pausa)
        passano(2 * 60_000)
        assertFalse(telefono.collegato)
        assertFalse(insegna.mostrata)
    }

    @Test
    fun `Ferma ferma entro mezzo secondo, anche a metà di una lettura lenta`() = scena {
        telefono.lenta = 30_000
        val fine = compito { leggi(); tocca(elemento("Invia")) }
        assertEquals(1, telefono.letture)
        motore.ferma()
        passano(500)
        assertNull(fine())
        assertFalse(telefono.collegato)
        assertTrue(stato is Stato.Finito)
        passano(120_000)
        assertEquals(1, telefono.letture)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `senza la striscia il compito non parte`() = scena {
        insegna.siVede = false
        val fine = compito { leggi() }
        assertNull(fine())
        assertEquals(0, telefono.letture)
    }

    @Test
    fun `un'app mai vista si chiede prima di leggerla, e solo guardarla vuol dire solo guardarla`() = scena(schermata(titolo("Appunti"), tasto("Apri", "apri"), elencoCheScorre(testo("uno")))) {
        portiere.scelte.clear()
        val esiti = mutableListOf<Esito>()
        compito {
            val letto = leggi()
            esiti += letto.esito
            esiti += tocca(letto.schermo!!.elementi.first { it.nome == "Apri" }).esito
            esiti += scorri(leggi().schermo!!.elementi.first { it.ruolo == Ruolo.ELENCO }).esito
            esiti += indietro().esito
        }
        assertEquals(CHAT, (stato as Stato.AppNuova).pacchetto)
        assertEquals("prima della risposta non ha letto", 0, telefono.letture)
        rispondi(Scelta.GUARDA)
        passano(5_000)
        assertEquals(listOf(Esito.FATTO, Esito.SOLO_GUARDARE, Esito.FATTO, Esito.SOLO_GUARDARE), esiti)
        assertEquals(listOf("Scorri $CHAT:id/elenco"), telefono.fatti)
        assertEquals("la scelta resta", Scelta.GUARDA, portiere.scelte[CHAT])
    }

    @Test
    fun `un'app su mai non si legge e non si apre, nemmeno se la scelta dice il contrario`() {
        for (app in listOf("com.x8bit.bitwarden", "com.android.settings", "com.google.android.permissioncontroller", "com.android.vending", "com.android.systemui", "com.paypal.android.p2pmobile", "red.filo.app")) scena {
            telefono.davanti = app
            portiere.scelte[app] = Scelta.USA
            val esiti = mutableListOf<Esito>()
            compito { esiti += leggi().esito; esiti += apri(app).esito }
            // Ogni divieto lascia il posto alla persona.
            motore.riprendi()
            passano(2_000)
            assertEquals(app, listOf(Esito.APP_VIETATA, Esito.APP_VIETATA), esiti)
            assertEquals(app, 0, telefono.letture)
            assertTrue(app, telefono.fatti.none { it == "Apri $app" })
        }
    }

    @Test
    fun `il sito di una banca nel browser è una banca`() = scena(schermata(campo("Cerca", "www.intesasanpaolo.com/accesso", "url_bar"), testo("Saldo"))) {
        var esito: Risposta? = null
        compito { esito = leggi() }
        assertEquals(Esito.APP_VIETATA, esito!!.esito)
        assertNull(esito.schermo)
    }

    @Test
    fun `una schermata protetta non si legge, e non sembra vuota`() = scena {
        telefono.protetta = true
        val fine = compito { leggi() }
        assertEquals(Esito.PROTETTA, fine()!!.esito)
        assertNull(fine()!!.schermo)
    }

    @Test
    fun `il messaggio parte solo dopo un sì che ne mostra testo e destinatario, e parte una volta sola`() = scena {
        val fine = compito { tocca(elemento("Invia")) }
        assertEquals(emptyList<String>(), telefono.fatti)
        with(domanda.richiesta) {
            assertTrue(forte)
            assertEquals("arrivo alle 9", testo)
            assertEquals("a Giulia Bruni", aChi)
            assertEquals("Manda a Giulia Bruni", tasto)
        }
        rispondi(true)
        passano(5_000)
        assertEquals(listOf("Tocca Invia"), telefono.fatti)
        assertEquals("non dice «mandato» se non lo vede", "Premuto, non so se è arrivato", fine()!!.perche)
    }

    @Test
    fun `dice che è arrivato solo quando il messaggio si legge nella chat`() = scena {
        telefono.alFare = { telefono.schermata = schermata(titolo("Giulia Bruni"), testo("arrivo alle 9"), campo("Messaggio", null, "messaggio"), tasto("Invia", "invia")) }
        val fine = compito { tocca(elemento("Invia")) }
        rispondi(true)
        assertEquals("Si legge nella schermata", fine()!!.perche)
    }

    @Test
    fun `un messaggio corto non risulta arrivato perché stava già in un altro`() {
        for (ultimo in listOf("guarda su Facebook", "ok")) scena(chat(scritto = "ok", ultimo = ultimo)) {
            telefono.alFare = { telefono.schermata = chat(scritto = null, ultimo = ultimo) }
            val fine = compito { tocca(elemento("Invia")) }
            rispondi(true)
            assertEquals(ultimo, "Premuto, non so se è arrivato", fine()!!.perche)
        }
    }

    @Test
    fun `un orologio che va avanti non ferma un tocco, e la domanda non ricopia la schermata`() {
        fun lettore(secondi: Int) = schermata(titolo("Ascolto"), testo("1:0$secondi"), tasto("Pausa", "pausa"))
        fun inRiga(secondi: Int) = schermata(titolo("Ascolto"), testo("Puntata 12"), Grezzo("android.widget.LinearLayout", figli = listOf(testo("1:0$secondi"), tasto("Pausa", "pausa"))))
        for (dove in listOf(::lettore, ::inRiga)) scena(dove(1)) {
            val fine = compito { tocca(elemento("Pausa")) }
            assertFalse("Ascolto" in domanda.richiesta.aChi.orEmpty())
            telefono.schermata = dove(4)
            rispondi(true)
            assertEquals(Esito.FATTO, fine()!!.esito)
            assertEquals(listOf("Tocca Pausa"), telefono.fatti)
        }
    }

    @Test
    fun `un sì troppo svelto era per l'app sotto, e un no non fa niente`() = scena {
        var fine: Risposta? = null
        ambito.launch { motore.compito("Prova") { tocca(elemento("Invia")).also { fine = it } } }
        passano(10)
        val chiesta = domanda
        assertFalse(motore.rispondi(chiesta, true))
        passano(Motore.SVELTO)
        assertFalse("una domanda che non è quella davanti", motore.rispondi(chiesta.copy(), true))
        assertTrue(motore.rispondi(chiesta, false))
        passano(1_000)
        assertEquals(Esito.RIFIUTATO, fine!!.esito)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `se mentre leggi la domanda il destinatario cambia, il sì non vale e si richiede`() = scena {
        compito { tocca(elemento("Invia")) }
        telefono.schermata = chat(conChi = "Marco Neri")
        rispondi(true)
        assertEquals(emptyList<String>(), telefono.fatti)
        assertEquals("a Marco Neri", domanda.richiesta.aChi)
        rispondi(true)
        assertEquals(listOf("Tocca Invia"), telefono.fatti)
    }

    @Test
    fun `un messaggio che arriva intanto non cambia il pulsante, e la domanda resta quella`() = scena {
        val fine = compito { tocca(elemento("Invia")) }
        telefono.schermata = chat(ultimo = "ci sei?")
        rispondi(true)
        assertEquals(listOf("Tocca Invia"), telefono.fatti)
        assertEquals(Esito.FATTO, fine()!!.esito)
    }

    @Test
    fun `l'elemento cambiato sotto il dito non si tocca`() = scena(schermata(tasto("Apri il calendario", "cambia"))) {
        val fine = compito { val e = elemento("Apri il calendario"); telefono.schermata = schermata(tasto("Elimina tutto", "cambia")); tocca(e) }
        assertEquals(Esito.CAMBIATO, fine()!!.esito)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `un elemento di un'altra lettura non si tocca`() = scena(schermata(tasto("Apri", "apri"))) {
        val fine = compito { leggi(); tocca(Elemento(1, Ruolo.PULSANTE, "Invia")) }
        assertEquals(Esito.NON_TROVATO, fine()!!.esito)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `un invio non riuscito non si ripete da solo`() = scena {
        telefono.riuscita = Riuscita.NO
        val fine = compito { tocca(elemento("Invia")) }
        rispondi(true)
        passano(60_000)
        assertEquals(listOf("Tocca Invia"), telefono.fatti)
        assertEquals(Esito.NON_RIUSCITO, fine()!!.esito)
    }

    @Test
    fun `fermato dopo un invio, la striscia dice cosa è già partito`() = scena {
        compito { tocca(elemento("Invia")); delay(60_000) }
        rispondi(true)
        motore.ferma()
        passano(100)
        assertTrue((stato as Stato.Finito).frase, "Già fatto: Toccato «Invia»" in (stato as Stato.Finito).frase)
    }

    @Test
    fun `password e codici non si leggono e non si scrivono, e lì Filo lascia il posto`() = scena(schermata(titolo("Accesso"), campo("La tua parola", null, "p", Segno.PASSWORD), campo("Codice di verifica", "482913", "c"), campo("Numero di carta", "4111 1111 1111 1111", "n"))) {
        val esiti = mutableListOf<Risposta>()
        compito {
            esiti += leggi()
            for (i in 1..3) esiti += scrivi(leggi().schermo!!.elementi[i], "ciao")
        }
        repeat(3) { motore.riprendi(); passano(3_000) }
        assertEquals(listOf(Esito.FATTO) + List(3) { Esito.NON_SI_PUO }, esiti.map { it.esito })
        val detto = "${esiti.map { it.schermo to it.perche }} ${motore.passi.value}"
        assertFalse(detto, "482913" in detto || "4111" in detto)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `una carta o un IBAN non si scrivono nemmeno in un campo qualunque, e non restano fra i passi`() {
        for (segreto in listOf("4111 1111 1111 1111", "IT60X0542811101000000123456")) scena {
            val fine = compito { scrivi(elemento("Messaggio"), "eccola: $segreto") }
            assertEquals(Esito.NON_SI_PUO, fine()!!.esito)
            assertEquals(emptyList<String>(), telefono.fatti)
            assertFalse(segreto in "${motore.passi.value}")
        }
    }

    @Test
    fun `scrivere sopra una bozza dice cosa sparisce`() = scena {
        compito { scrivi(elemento("Messaggio"), "arrivo alle 10") }
        assertFalse(domanda.richiesta.forte)
        assertEquals("arrivo alle 10", domanda.richiesta.testo)
        assertEquals("arrivo alle 9", domanda.richiesta.sparisce)
        rispondi(true)
        assertEquals(1, telefono.fatti.size)
    }

    @Test
    fun `dopo quaranta passi chiede se continuare`() = scena(schermata(titolo("Appunti"), elencoCheScorre(testo("uno")))) {
        compito { repeat(60) { scorri(leggi().schermo!!.elementi.first { it.ruolo == Ruolo.ELENCO }) } }
        passano(120_000)
        assertEquals(Motore.PASSI, telefono.fatti.size)
    }

    @Test
    fun `senza risposta entro due minuti il compito va in pausa e il gesto non parte`() = scena {
        compito { tocca(elemento("Invia")) }
        passano(125_000)
        assertTrue(stato is Stato.Pausa)
        assertEquals(emptyList<String>(), telefono.fatti)
    }

    @Test
    fun `mai più quest'app chiude il compito e la scelta resta`() = scena {
        compito { leggi(); delay(60_000) }
        motore.maiPiu()
        passano(500)
        assertFalse(telefono.collegato)
        assertEquals(Scelta.MAI, portiere.scelte[CHAT])
    }

    @Test
    fun `ripreso da un'altra app, torna in quella del compito`() = scena {
        val fine = compito { leggi(); delay(3_000); leggi() }
        motore.pausa("Fermo mentre guardi i passi")
        telefono.davanti = "red.filo.app"
        passano(3_000)
        motore.riprendi()
        passano(3_000)
        assertEquals(listOf("Apri $CHAT"), telefono.fatti)
        assertEquals(Esito.FATTO, fine()!!.esito)
    }
}
