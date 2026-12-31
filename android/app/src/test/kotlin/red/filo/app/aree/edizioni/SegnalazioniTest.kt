package red.filo.app.aree.edizioni

import android.util.Base64
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.math.BigInteger
import java.security.KeyFactory
import java.security.interfaces.ECPrivateKey
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.concurrent.CopyOnWriteArrayList
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.filo.IlFilo
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Segnalazioni.Perche
import red.filo.app.comune.senzaAvvio
import red.filo.app.finti.AccessoFinto

/** Chi riceve i feedback, finto: [dice] è ciò che risponde, niente se non ci si arriva. */
private object Server {
    val ARRIVATA: JSONObject? = JSONObject("""{"ok":true,"stato":"in_coda","num":42}""")
    @Volatile var dice = ARRIVATA
    val scritte = CopyOnWriteArrayList<JSONObject>()
    val accesso = AccessoFinto().apply {
        server = { funzione, dati ->
            assertEquals("feedbackSubmit", funzione)
            scritte += dati
            dice
        }
    }
}

private val DETTI = CopyOnWriteArrayList<String>()

/** L'area vera, col server finto e senza aspettare il telefono: [Coda.lavora] parte subito. */
private object ConServerFinto : Area by Edizioni {
    override fun accesso(servizi: Servizi) = Server.accesso
    override fun segnalazioni(servizi: Servizi) = Coda(
        File(servizi.contesto.filesDir, "segnalazioni"), servizi::mandaSegnalazione, Lucchetto(PUBBLICA), "1.2.3", { DETTI += it },
    ) { servizi.ambito.launch { servizi.coda!!.lavora() } }
}

class ConLeSegnalazioni : FiloApp() {
    override val elenco = listOf(Casa.senzaAvvio(), IlFilo, ConServerFinto)
}

/** Una coppia di chiavi solo per questa prova. */
private const val PUBBLICA = "BFa4P_T2ZuIN0wHbotx7kyV6pRSa5mOwrNVTvKt0PGot1ElmdT7oznEJf6_aiK5luw1vRYYKutW8085Y-fqVL3A"
private const val PRIVATA = "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgvyKI8WrZRFK2gTs8J+V/sNXVKqS19xkfJmbuS6xEaayhRANCAARWuD/09mbi" +
    "DdMB26Lce5MleqUUmuZjsKzVU7yrdDxqLdRJZnU+6M5xCX+v2oiuZbsNb0WGCrrVvNPOWPn6lS9w"

/** Come apre il server: la chiave derivata è quella di [Lucchetto.deriva]. */
private fun apri(chiuso: String): String {
    val b = Base64.decode(chiuso.removePrefix("FENC1:"), Base64.URL_SAFE)
    val chiavi = KeyFactory.getInstance("EC")
    val mia = chiavi.generatePrivate(PKCS8EncodedKeySpec(Base64.decode(PRIVATA, Base64.DEFAULT))) as ECPrivateKey
    val sua = chiavi.generatePublic(ECPublicKeySpec(ECPoint(BigInteger(1, b.copyOfRange(2, 34)), BigInteger(1, b.copyOfRange(34, 66))), mia.params))
    val segreto = KeyAgreement.getInstance("ECDH").run { init(mia); doPhase(sua, true); generateSecret() }
    val chiave = SecretKeySpec(Lucchetto.deriva(segreto, b.copyOfRange(1, 66)), "AES")
    return String(Cipher.getInstance("AES/GCM/NoPadding").run { init(Cipher.DECRYPT_MODE, chiave, GCMParameterSpec(128, b, 66, 12)); doFinal(b, 78, b.size - 78) })
}

@RunWith(AndroidJUnit4::class)
@Config(application = ConLeSegnalazioni::class, qualifiers = "w411dp-h891dp-mdpi")
class SegnalazioniTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val coda get() = servizi.coda!!

    @After
    fun rimetti() {
        Server.dice = Server.ARRIVATA
        Server.scritte.clear()
        DETTI.clear()
    }

    private fun aspetta(testo: String) = schermo.waitUntil("si vede «$testo»", 5_000) { schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().isNotEmpty() }

    @Test
    fun `una risposta tenuta premuta si segnala senza uscire, e a chi fa Filo arriva con la sua domanda e nient'altro`() {
        runBlocking {
            val prima = servizi.filo.aggiungi(CosaNelFilo.Domanda("Il compleanno di Marta Verdi?")).id
            servizi.filo.aggiungi(CosaNelFilo.Risposta("Il 3 maggio.", finita = true, domanda = prima))
            val domanda = servizi.filo.aggiungi(CosaNelFilo.Domanda("Che funghi si mangiano?")).id
            servizi.filo.aggiungi(CosaNelFilo.Risposta("Tutti quelli rossi.", finita = true, domanda = domanda))
        }
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO) }
        aspetta("Tutti quelli rossi")

        schermo.onNodeWithText("Che funghi si mangiano?").performTouchInput { longClick() }
        schermo.onNodeWithText("Copia").assertExists()
        schermo.onNodeWithText("Segnala").assertDoesNotExist()
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }

        schermo.onNodeWithText("Tutti quelli rossi.", useUnmergedTree = true).performTouchInput { longClick() }
        schermo.onNodeWithText("Segnala").performClick()
        aspetta("Mandi a chi fa Filo questa risposta e la domanda")
        assertEquals("prima del motivo non parte niente", emptyList<Any>(), Server.scritte)
        schermo.onNodeWithText(Perche.OFFENSIVA.voce).performClick()

        schermo.waitUntil("arriva", 10_000) { Server.scritte.isNotEmpty() && coda.aspettano().isEmpty() }
        val arrivata = Server.scritte.single()
        assertEquals("Risposta segnalata dal telefono: È offensiva o pericolosa\n\nDomanda:\nChe funghi si mangiano?\n\nRisposta di Filo:\nTutti quelli rossi.", apri(arrivata.getString("text")))
        assertFalse("in chiaro non c'è niente di scritto dall'utente o dal modello", "funghi" in arrivata.toString() || "rossi" in arrivata.toString())
        assertEquals("solo questi campi: il numero lo dà il server", setOf("id", "text", "url", "name", "userAgent"), arrivata.keys().asSequence().toSet())
        assertEquals(listOf("Grazie. Parte appena c'è rete."), DETTI.toList())
    }

    @Test
    fun `ciò che il server non prende resta, e parte dopo una volta sola`() = runBlocking {
        Server.dice = null
        coda.segnala("Una risposta", null, Perche.FALSA)
        schermo.waitUntil(10_000) { Server.scritte.isNotEmpty() }
        assertFalse(coda.lavora())
        assertEquals(1, coda.aspettano().size)

        Server.dice = Server.ARRIVATA
        assertTrue(coda.lavora())
        assertEquals(emptyList<File>(), coda.aspettano())
        assertEquals("sempre la stessa: il server la riconosce dall'id", 1, Server.scritte.map { it.getString("id") }.toSet().size)
    }

    @Test
    fun `una che il server rifiuta resta, lo dice una volta, e parte quando la accetta`() = runBlocking {
        Server.dice = JSONObject("""{"ok":false,"reason":"campo_non_valido"}""")
        coda.segnala("Una risposta", null, Perche.FALSA)
        schermo.waitUntil(10_000) { DETTI.size == 2 }
        assertTrue(DETTI.last(), "non è partita" in DETTI.last())
        assertTrue("riprovare subito non serve", coda.lavora())
        assertEquals("una volta sola", 2, DETTI.size)
        assertEquals(1, coda.aspettano().size)

        Server.dice = Server.ARRIVATA
        coda.lavora()
        assertEquals(emptyList<File>(), coda.aspettano())
    }

    @Test
    fun `una rimasta nella forma di prima parte lo stesso`() = runBlocking {
        val cartella = File(servizi.contesto.filesDir, "segnalazioni").apply { mkdirs() }
        File(cartella, "0123456789abcdef0123456789abcdef.json").writeText("""{"text":{"stringValue":"FENC1:prima"},"url":{"stringValue":"FENC1:"},"title":{"stringValue":""}}""")
        assertTrue(coda.lavora())
        assertEquals("FENC1:prima", Server.scritte.single().getString("text"))
        assertEquals(emptyList<File>(), coda.aspettano())
    }

    @Test
    fun `una lunghissima parte tagliata, dicendolo, e sta in ciò che il server accetta`() = runBlocking {
        coda.segnala("è🧵".repeat(5_000), "perché? ".repeat(2_000), Perche.ALTRO)
        schermo.waitUntil(10_000) { Server.scritte.isNotEmpty() }
        val chiuso = Server.scritte.first().getString("text")
        assertTrue("${chiuso.length}", chiuso.length <= 10_000)
        val testo = apri(chiuso)
        assertTrue(testo.endsWith("🧵 […tagliato]") || testo.endsWith("è […tagliato]"))
        assertEquals(listOf("Grazie. È lunga: parte l'inizio, appena c'è rete."), DETTI.toList())
    }

    @Test
    fun `una busta del PC e una del telefono si aprono con la stessa chiave`() {
        val delPc = "FENC1:AQRTD_FrrDTt5rlL7fG9BSmFXHxeS_NQxjvEstDafMSPMIeZnVfVN1oJz9mBsOCWDMbDdeQXm1MnWKnLGb8HdJurrPlCg_qO5I3V-xkrr9e_QMbs3rZ6P2zJkdlGZkzxwOywj5eERGKMBW6PV_u_YKWKq0BsGexwtKDWyaLJNogffw"
        assertEquals("Così la chiude il PC: è tutto qui.", apri(delPc))
        // Una coordinata su duecentocinquanta è più corta di 32 byte: poche buste non la incontrerebbero.
        repeat(600) { assertEquals("ciao 🧵 $it", apri(Lucchetto(PUBBLICA).chiudi("ciao 🧵 $it"))) }
    }
}
