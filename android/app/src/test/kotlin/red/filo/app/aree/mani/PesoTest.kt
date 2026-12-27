package red.filo.app.aree.mani

import android.content.Context
import android.text.InputType
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
        val s = letta(testo("Il codice di accesso è ${segreti[0]}"), testo("Paga con ${segreti[1]}"), testo("Bonifico su ${segreti[2]}"), testo("Ci vediamo alle 9, è «bellissimo» 🙂")).schermo
        for (segreto in segreti) assertFalse(segreto, segreto in "$s")
        assertEquals(listOf(true, true, true, false), s.elementi.map { it.coperto })
        assertEquals("Ci vediamo alle 9, è «bellissimo» 🙂", s.elementi.last().nome)
    }

    @Test
    fun `i campi segreti si riconoscono da come sono fatti, anche una cifra per casella`() {
        val attesi = mapOf(
            campo(null, null, "x", Segno.PASSWORD) to Segreto.PASSWORD, campo("Codice di verifica", "1", "x") to Segreto.CODICE, campo("Numero di carta", "1", "x") to Segreto.CARTA,
            campo("CVV", "123", "x") to Segreto.CARTA, campo("IBAN", "IT60", "x") to Segreto.IBAN, campo("Messaggio", "ciao", "x") to null,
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
        for ((app, nome, lavoro) in listOf(Triple("it.asl.finta", "ASL Finta", false), Triple("com.tinder", "Tinder", false), Triple("finta.gestionale", "Gestionale", true))) {
            assertEquals(nome, Scelta.MAI, giudizio(app, nome, lavoro).scelta)
            val aperta = giudizio(app, nome, lavoro, mapOf(app to Scelta.USA))
            assertEquals(nome, Scelta.USA to false, aperta.scelta to aperta.fissa)
        }
        for ((app, nome) in listOf("finta.banca" to "Banca Finta", "com.paypal.android.p2pmobile" to "PayPal", "com.x8bit.bitwarden" to "Bitwarden", "com.android.settings" to "Impostazioni", "com.android.vending" to "Play Store", "red.filo.app" to "Filo")) {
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
