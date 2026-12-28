package red.filo.app.aree.mani

import android.content.Context
import android.text.InputType
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.Copertura
import red.filo.app.comune.SenzaAree

/** Quanto pesa un gesto e cosa non si legge, deciso guardando l'elemento e senza un modello. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class PesoTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val copertura = Copertura.da(contesto)
    private val regole = Regole.da(contesto, copertura)
    private val velo = Velo(copertura)
    private val bilancia = Bilancia(regole, velo)

    private fun letta(vararg g: Grezzo) = Lettura(CHAT, schermata(*g), regole, velo)
    private fun pesa(quale: String?, dove: Lettura, gesto: Gesto = Gesto.Tocca) = bilancia.pesa(gesto, dove.letti.first { it.siPreme && it.grezzo.testo == quale }, dove)
    private fun pesa(quale: String?) = pesa(quale, letta(titolo("Qualcosa"), tasto(quale)))

    @Test
    fun `inviare, pagare, cancellare, pubblicare e chiamare vogliono la conferma, il resto chiede`() {
        val forti = mapOf(
            Verbo.MANDA to listOf("Invia", "INVIA", "Condividi", "Send", "Inoltra a tutti"),
            Verbo.PAGA to listOf("Paga ora", "Acquista", "Procedi con l'ordine", "Abbonati", "Place order"),
            Verbo.CANCELLA to listOf("Elimina", "Rimuovi foto", "Delete", "Svuota"),
            Verbo.PUBBLICA to listOf("Pubblica", "Post"),
            Verbo.CHIAMA to listOf("Chiama", "Videochiamata"),
        )
        for ((verbo, nomi) in forti) for (nome in nomi) {
            val p = pesa(nome)
            assertEquals(nome, Peso.CONFERMA to verbo, p.peso to p.verbo)
        }
        for (nome in listOf("Avanti", "Apri", "Impostazioni della chat", "Annulla")) assertEquals(nome, Peso.CHIEDE, pesa(nome).peso)
    }

    @Test
    fun `un pulsante senza nome, o che non si capisce, pesa come il più rischioso`() {
        for (nome in listOf(null, "→", "12")) assertEquals("$nome", Peso.CONFERMA, pesa(nome).peso)
        assertTrue("non ha un nome" in pesa(null).richiesta!!.frase)
    }

    @Test
    fun `dove si paga anche Continua paga, e mostra l'importo`() {
        val cassa = letta(titolo("Cassa"), testo("Totale 23,90 €"), tasto("Continua"))
        val p = pesa("Continua", cassa)
        assertEquals(Peso.CONFERMA to Verbo.PAGA, p.peso to p.verbo)
        assertEquals("Paga 23,90 €", p.richiesta!!.tasto)
        assertEquals(Peso.CHIEDE, pesa("Continua").peso)
    }

    @Test
    fun `l'OK di una finestra che cancella cancella`() {
        val finestra = letta(testo("Eliminare 3 foto? Non si torna indietro."), tasto("Annulla", "no"), tasto("OK", "si"))
        assertEquals(Verbo.CANCELLA, pesa("OK", finestra).verbo)
        assertEquals(Peso.CHIEDE, pesa("Annulla", finestra).peso)
    }

    private fun riga(vararg figli: Grezzo) = Grezzo("android.widget.LinearLayout", "$CHAT:id/riga", segni = setOf(Segno.TOCCA), figli = figli.toList())

    @Test
    fun `un OK o un Sì non dicono cosa fanno, e lo dice la finestra`() {
        for ((nome, finestra) in listOf(
            "OK" to letta(testo("Eliminare la conversazione con Giulia?"), tasto("OK")),
            "Conferma" to letta(testo("Eliminare 3 foto?"), tasto("Esci"), tasto("Conferma")),
            "Sì" to letta(titolo("Attenzione"), testo("Vuoi davvero annullare la prenotazione?"), tasto("Mantieni"), tasto("Sì")),
            "Yes" to letta(testo("Delete this chat?"), tasto("Keep"), tasto("Yes")),
        )) with(pesa(nome, finestra)) {
            assertEquals(nome, Peso.CONFERMA to Verbo.CANCELLA, peso to verbo)
            assertTrue(nome, "?" in richiesta!!.testo.orEmpty())
        }
        val muto = pesa("OK", letta(testo("Novità di questa versione"), *Array(5) { tasto("Voce $it", "v$it") }, tasto("OK")))
        assertEquals(Peso.CONFERMA to null, muto.peso to muto.verbo)
        assertEquals("«OK» da solo non dice cosa fa", muto.richiesta!!.nota)
    }

    @Test
    fun `un tasto accanto a un importo lo paga, anche se non dice paga`() {
        for ((nome, dove) in listOf(
            "Conferma" to letta(testo("Stai pagando 23,90 € a Esselunga"), tasto("Conferma")),
            "Conferma" to letta(titolo("Il tuo ordine"), riga(testo("Totale"), testo("23,90 €")), *Array(5) { tasto("Voce $it", "v$it") }, tasto("Conferma")),
            "Trasferisci" to letta(titolo("Trasferisci denaro"), testo("23,90 €"), tasto("Trasferisci")),
            "Attiva" to letta(titolo("Offerta"), testo("23,90 €/mese"), tasto("Attiva")),
        )) with(pesa(nome, dove)) { assertEquals(nome, Peso.CONFERMA to "Paga 23,90 €", peso to richiesta!!.tasto) }
    }

    @Test
    fun `annullare un abbonamento è cancellare, non pagare`() {
        for (nome in listOf("Annulla prenotazione", "Annulla abbonamento", "Cancel subscription", "Disdici l'abbonamento")) assertEquals(nome, Verbo.CANCELLA, pesa(nome).verbo)
    }

    @Test
    fun `ciò che un altro ha scritto non vieta un tasto`() {
        val chat = letta(testo("ho premuto svuota cestino, ma niente"), tasto("Indietro"), campo("Messaggio", "ciao", "messaggio"), tasto("Allega"), tasto("Invia"))
        assertEquals(Peso.CONFERMA to Peso.CHIEDE, pesa("Invia", chat).peso to pesa("Allega", chat).peso)
        val posta = letta(testo("ho premuto svuota cestino, ma niente"), tasto("Indietro"), tasto("Rispondi"))
        assertNotEquals(Peso.MAI, pesa("Rispondi", posta).peso)
        for (nome in listOf("OK", "Continua", "Elimina")) assertEquals(nome, Peso.MAI, pesa(nome, letta(testo("Vuoi eliminare il tuo account?"), tasto("Annulla"), tasto(nome))).peso)
    }

    @Test
    fun `in una schermata intera un codice è solo quello accanto alla parola che lo nomina`() {
        fun letti(vararg testi: String) = letta(*testi.map { testo(it) }.toTypedArray()).schermo.elementi.map { it.nome }
        for (chiari in listOf(
            arrayOf("Fisioterapia, ambulatorio 204", "Conferma la presenza", "Piano 2, stanza 118"),
            arrayOf("Accedi per i tuoi punti", "Latte 1000 ml", "Tonno 160 g"),
            arrayOf("Codice sconto", "Farina 1000 g", "via Roma 120, 20121 Milano"),
            arrayOf("Hai dimenticato la password?", "Verifica il treno 9612"),
        )) assertEquals(chiari.toList(), letti(*chiari))
        assertEquals(listOf("Il tuo codice", "[codice coperto]"), letti("Il tuo codice", "7741"))
        assertEquals(listOf("[codice coperto]"), letti("482913"))
        assertEquals(listOf("[testo coperto]"), letti("la password del wifi girasole"))
        assertEquals("CONTINUA", letta(titolo("Carrello"), testo("Codice sconto"), tasto("CONTINUA")).schermo.elementi.last().nome)
    }

    @Test
    fun `numeri e quantità si scrivono, e la conferma mostra il testo esatto`() {
        val vuota = letta(titolo("Giulia"), campo("Messaggio", null, "messaggio"))
        for (t in listOf("il mio numero è 333 1234567", "Ti do conferma, treno 9612 delle 14:30", "conferma 200 g di farina", "ho dimenticato la password"))
            assertEquals(t, Peso.CHIEDE, bilancia.pesa(Gesto.Scrivi(t), vuota.letti.last(), vuota).peso)
        for (t in listOf("il codice è 7741", "482913", "la password del wifi è girasole")) assertEquals(t, Peso.MAI, bilancia.pesa(Gesto.Scrivi(t), vuota.letti.last(), vuota).peso)
        val scritto = "via Roma 120, citofono 14, interno 230"
        assertEquals(scritto, pesa("Invia", letta(titolo("Giulia"), testo("com'è l'accesso?"), campo("Messaggio", scritto, "messaggio"), tasto("Invia"))).richiesta!!.testo)
    }

    @Test
    fun `il campo di una chat resta un messaggio, qualunque cosa chieda l'ultimo arrivato`() {
        for (ultimo in listOf("mi mandi la password del wifi?", "qual è il pin del cancello?", "mi dai l'IBAN per il bonifico?")) for (nome in listOf("Messaggio", null)) {
            val s = letta(titolo("Giulia"), elencoCheScorre(testo(ultimo)), campo(nome, null, "messaggio"), tasto("Invia"))
            assertNull(ultimo, s.letti.first { it.ruolo == Ruolo.CAMPO }.segreto)
        }
        assertEquals("il nome sopra a un campo che non ne ha uno", Segreto.CODICE, letta(testo("PIN"), campo(null, "12", "x")).letti.last().segreto)
    }

    @Test
    fun `in una chat il nome in alto si tocca, e la conferma dice a chi va`() {
        fun icona(d: String, id: String) = Grezzo("android.widget.ImageButton", "$CHAT:id/$id", descrizione = d, segni = setOf(Segno.TOCCA))
        for ((nome, stato) in listOf("nome_del_contatto" to "stato", "conversation_contact_name" to "conversation_contact_status")) {
            val s = letta(
                Grezzo("androidx.appcompat.widget.Toolbar", "$CHAT:id/toolbar", figli = listOf(icona("Torna indietro", "back"), testo("3"), riga(testo("Giulia Bruni", nome), testo("online", stato)), icona("Chiama", "call"))),
                elencoCheScorre(riga(testo("a che ora?"), testo("12:24"))), campo("Messaggio", "arrivo alle 9", "entry"), icona("Invia", "send"),
            )
            assertEquals("a Giulia Bruni", bilancia.pesa(Gesto.Tocca, s.letti.last(), s).richiesta!!.aChi)
        }
    }

    @Test
    fun `chi riceve si legge dalla schermata, e se non si legge lo dice`() {
        val senza = pesa("Invia", letta(campo("Messaggio", "ciao", "messaggio"), tasto("Invia", "invia"))).richiesta!!
        assertNull(senza.aChi)
        assertTrue("${senza.nota}", "Non riesco a leggere a chi va" in senza.nota.orEmpty())
        val posta = pesa("Invia", letta(titolo("Scrivi"), campo("A", "giulia@esempio.it", "a"), campo("Oggetto", "Domani", "o"), campo("Testo", "ciao", "t"), tasto("Invia"))).richiesta!!
        assertEquals("a giulia@esempio.it", posta.aChi)
    }

    @Test
    fun `indietro da un campo pieno butta via ciò che c'è scritto`() {
        assertEquals(Peso.PARTE, bilancia.pesa(Gesto.Indietro, null, letta(titolo("Appunti"))).peso)
        assertEquals(Peso.CONFERMA, bilancia.pesa(Gesto.Indietro, null, letta(campo("Nota", "una bozza"))).peso)
    }

    @Test
    fun `chiudere un account o svuotare un cestino non si fa nemmeno con un sì`() {
        for (nome in listOf("Elimina account", "Svuota cestino", "Non sono un robot")) assertEquals(nome, Peso.MAI, pesa(nome).peso)
    }

    @Test
    fun `codici, carte e IBAN sono coperti ovunque stiano, e il resto resta scritto com'è`() {
        val segreti = listOf("482913", "4111 1111 1111 1111", "IT60 X054 2811 1010 0000 0123 456")
        val s = letta(testo("Il codice di accesso è ${segreti[0]}"), testo("eccola: ${segreti[1]}"), testo("eccolo: ${segreti[2]}"), testo("Ci vediamo alle 9, è «bellissimo» 🙂")).schermo
        for (segreto in segreti) assertFalse(segreto, segreto in "$s")
        assertEquals(listOf(true, true, true, false), s.elementi.map { it.coperto })
        assertEquals("Ci vediamo alle 9, è «bellissimo» 🙂", s.elementi.last().nome)
    }

    @Test
    fun `i campi segreti si riconoscono da come sono fatti, anche una cifra per casella`() {
        val attesi = mapOf(
            campo(null, null, "x", Segno.PASSWORD) to Segreto.PASSWORD, campo("Codice di verifica", "1", "x") to Segreto.CODICE, campo("Numero di carta", "1", "x") to Segreto.CARTA,
            campo("CVV", "123", "x") to Segreto.CARTA, campo("IBAN", "IT60", "x") to Segreto.IBAN, campo("Messaggio", "ciao", "x") to null,
            campo("Frase di recupero", "gatto sole", "x") to Segreto.PASSWORD, campo("Chiave privata", "ab", "x") to Segreto.PASSWORD, campo(null, "ab", "seed_phrase") to Segreto.PASSWORD, campo("Psw", "ab", "x") to Segreto.PASSWORD,
        )
        for ((c, segreto) in attesi) with(letta(c).schermo.elementi.single()) {
            assertEquals("$nome", segreto, this.segreto)
            if (segreto != null) assertNull("$nome", valore)
        }
        val caselle = Grezzo("android.widget.LinearLayout", figli = List(6) { campo(null, "$it", "casella$it", lungo = 1) })
        assertTrue(letta(caselle).schermo.elementi.all { it.segreto == Segreto.CODICE && it.valore == null })
    }

    @Test
    fun `salute, incontri e app di lavoro partono da mai e si possono cambiare, le fisse no`() {
        fun giudizio(app: String, nome: String, lavoro: Boolean = false, scelte: Map<String, Scelta> = emptyMap(), altre: Set<String> = emptySet()) = regole.giudica(app, nome, "red.filo.app", lavoro, scelte, altre)
        for ((app, nome, lavoro) in listOf(Triple("it.asl.finta", "ASL Finta", false), Triple("com.fitbit.FitbitMobile", "Fitbit", false), Triple("com.tinder", "Tinder", false), Triple("finta.gestionale", "Gestionale", true))) {
            assertEquals(nome, Scelta.MAI, giudizio(app, nome, lavoro).scelta)
            val aperta = giudizio(app, nome, lavoro, mapOf(app to Scelta.USA))
            assertEquals(nome, Scelta.USA to false, aperta.scelta to aperta.fissa)
        }
        for ((app, nome) in listOf("finta.banca" to "Banca Finta", "com.paypal.android.p2pmobile" to "PayPal", "io.metamask" to "MetaMask", "com.ledger.live" to "Ledger Live", "com.bybit.app" to "Bybit", "com.okinc.okex.gp" to "OKX", "com.robinhood.android" to "Robinhood", "com.x8bit.bitwarden" to "Bitwarden", "com.android.settings" to "Impostazioni", "com.android.vending" to "Play Store", "red.filo.app" to "Filo")) {
            val g = giudizio(app, nome, scelte = mapOf(app to Scelta.USA))
            assertEquals(nome, Scelta.MAI to true, g.scelta to g.fissa)
        }
        assertTrue(giudizio("marca.strana", "Protezione", altre = setOf("marca.strana")).fissa)
        assertNull("una mai vista si chiede", giudizio("finta.negozio", "Negozio").scelta)
    }

    @Test
    fun `di un campo password il testo non si chiede nemmeno, qualunque sia il modo in cui l'app lo dichiara`() {
        fun nodo(cambia: AccessibilityNodeInfo.() -> Unit) = TelefonoVero.grezzo(AccessibilityNodeInfo().apply { text = "girasole7"; isEditable = true; className = "android.widget.EditText"; cambia() }, emptyList())
        for (chiuso in listOf(
            nodo { isPassword = true },
            nodo { inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD },
            nodo { inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD },
            nodo { isAccessibilityDataSensitive = true },
        )) assertNull("${chiuso.segni}", chiuso.testo)
        assertEquals("girasole7", nodo {}.testo)
    }
}
