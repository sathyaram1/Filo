package red.filo.app.aree.ricerca

import android.app.Application
import android.content.Intent
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

/** La ricerca vera in una casa finta: app, contatti e notifiche del telefono inventati, il resto com'è nell'app. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class RicercaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val telefono = TelefonoDiProva(app)
    private val domande = DomandeFinte()
    private val chiRisponde = object : Area {
        override val nome = "chi_risponde"
        override fun domande(servizi: Servizi) = domande
    }
    private var servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca, chiRisponde))
    private val permessi get() = servizi.permessi
    private val filo get() = servizi.filo as FiloFinto

    @After
    fun chiudi() = servizi.ambito.cancel()

    private fun accendi(persone: Boolean = true) {
        with(telefono) {
            installa("WhatsApp", "com.whatsapp")
            installa("WhatsApp Business", "com.whatsapp.w4b")
            installa("Mappe finte", "finta.mappe")
            rubrica.aggiungi("bruni", "Giulia Bruni", Rubrica.NUMERO to "+39 333 1112223", PROFILO_WHATSAPP to "x", CHIAMATA_WHATSAPP to "x", Rubrica.POSTA to "giulia@esempio.it")
            rubrica.aggiungi("rossi1", "Marco Rossi", Rubrica.NUMERO to "3334445556", Rubrica.DITTA to "Edil Prova")
            rubrica.aggiungi("rossi2", "Marco Rossi", Rubrica.NUMERO to "3337778889")
        }
        if (persone) permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza) { servizi.aree.schermate.first { it.nome == servizi.navigazione.pila.value.last().schermata }.contenuto(null) }
            }
        }
        aspetta("le fonti") { cercatore.cheSiChiama("Mappe finte") != null && (!persone || cercatore.cheSiChiama("Giulia Bruni") != null) }
    }

    private val cercatore get() = servizi.aree.risultati as Cercatore
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private val barra get() = schermo.onNodeWithContentDescription(SCRIVI_A_FILO)
    private fun riga(testo: String) = schermo.onNodeWithText(testo)

    /** Le righe si rifanno su un altro filo di lavoro: lo schermo le segue un attimo dopo. */
    private fun siVede(testo: String) = aspetta("si vede «$testo»") { riga(testo).isDisplayed() }

    private fun scrivi(testo: String) {
        barra.performTextInput(testo)
        aspettaLeRighe()
    }

    private fun aspettaLeRighe() {
        aspetta("le righe di ciò che è scritto") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
    }

    private fun scelte() = runBlocking { servizi.archivio.scelte().di(Dove.RICERCA).first() }
    private fun aspettaScelta(gesto: Gesto) = aspetta("$gesto") { scelte().any { it.scelta == gesto } }.also { schermo.waitForIdle() }
    private val partito: Intent? get() = shadowOf(app).nextStartedActivity

    /** L'altra app si apre davanti, e poi si torna. */
    private fun esci() = schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED).let {}
    private fun rientra() {
        schermo.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        schermo.waitForIdle()
    }

    @Test
    fun `aperta una cosa, tornati indietro e aperta un'altra, la volta dopo è prima la seconda`() {
        accendi()
        scrivi("wha")
        riga("WhatsApp").performClick()
        assertEquals("com.whatsapp", partito?.component?.packageName)
        assertEquals("la casa lo sa, per le quattro app", listOf("aperta com.whatsapp"), servizi.app.chieste)
        assertEquals("aprendo, le lettere sono servite", "", servizi.bozza.contenuto.value.testo)
        aspettaScelta(Gesto.APERTA)
        esci()
        rientra()
        assertEquals("tornando indietro si ritrovano", "wha", servizi.bozza.contenuto.value.testo)
        aspetta("la prima scelta") { cercatore.righe.value.esito?.accesa?.voce?.nome == "WhatsApp" }
        riga("WhatsApp Business").performClick()
        aspettaScelta(Gesto.SBAGLIATA)
        aspetta("imparata") { runBlocking { servizi.ricerca.leggi() }.any { it.nome == "WhatsApp Business" && it.parole.any { p -> p.testo == "wha" } } }
        partito
        scrivi("wha")
        aspetta("la seconda è accesa") { cercatore.righe.value.esito?.accesa?.voce?.nome == "WhatsApp Business" || run { cercatore.fuoco(true); false } }
        riga("WhatsApp Business").assertIsSelected()
        barra.performImeAction()
        assertEquals("com.whatsapp.w4b", partito?.component?.packageName)
        aspetta("Invio ricorda come il tocco") { scelte().count { it.scelta == Gesto.APERTA } == 3 }
        esci()
        rientra()
        assertEquals("anche dopo Invio si ritrovano", "wha", servizi.bozza.contenuto.value.testo)
    }

    @Test
    fun `una persona si apre nell'ultimo modo usato, e dal nome non parte mai una chiamata`() {
        accendi()
        scrivi("giulia")
        riga("Giulia Bruni").performClick()
        assertEquals("mai aperta: la sua chat, non la riga che chiama", PROFILO_WHATSAPP to "com.whatsapp", partito?.let { it.type to it.`package` })
        scrivi("giulia")
        riga("Giulia Bruni").performTouchInput { longClick() }
        riga("Chiama").performClick()
        assertEquals("«Chiama» prepara il numero e basta", Intent.ACTION_DIAL, partito?.action)
        aspetta("il modo nuovo") { cercatore.righe.value.contenuto.testo.isEmpty() && runBlocking { servizi.ricerca.leggi() }.any { it.nome == "Giulia Bruni" && it.sottotitolo == "Telefono" } }
        aspetta("in memoria") { cercatore.cheSiChiama("Giulia Bruni")?.sottotitolo == "Telefono" }
        scrivi("giulia")
        barra.performImeAction()
        assertEquals("l'ultimo modo era il telefono, e Invio non chiama", Intent.ACTION_DIAL, partito?.action)
        schermo.waitForIdle()
        scrivi("giulia?")
        riga("Chiedi a Filo").assertIsSelected()
        barra.performTextClearance()
        scrivi("marco rossi")
        riga("Messaggi · Edil Prova").assertIsDisplayed()
        riga("Messaggi · …8889").assertIsDisplayed()
        riga("Chiedi a Filo").assertIsSelected()
    }

    @Test
    fun `un nome senza risultati propone le persone, e col sì la stessa ricerca si rifà`() {
        accendi(persone = false)
        scrivi("giulia")
        riga("Giulia Bruni").assertDoesNotExist()
        riga("Chiedi a Filo").assertIsSelected()
        riga(Permesso.PERSONE.motivo).performClick()
        aspetta("la persona") { cercatore.righe.value.esito?.risultati?.any { it.voce.nome == "Giulia Bruni" } == true }
        riga("Giulia Bruni").assertIsDisplayed()
        riga(Permesso.PERSONE.motivo).assertDoesNotExist()
        assertEquals("giulia", servizi.bozza.contenuto.value.testo)
    }

    @Test
    fun `mandata via due volte la proposta non torna, e dal filo si rimette`() {
        accendi(persone = false)
        for (volta in 1..2) {
            scrivi("giulia".take(4 + volta))
            riga(Permesso.PERSONE.motivo).performTouchInput { swipeRight() }
            aspetta("il rifiuto $volta") { scelte().count { it.scelta == Gesto.RIFIUTATA } == volta }
            barra.performTextClearance()
            aspettaLeRighe()
        }
        aspetta("lo dice nel filo") { filo.eventi.isNotEmpty() }
        scrivi("giulia")
        riga(Permesso.PERSONE.motivo).assertDoesNotExist()
        runBlocking { filo.annulla(filo.eventi.single().id) }
        aspetta("la proposta torna") { cercatore.righe.value.proponiPersone }
        riga(Permesso.PERSONE.motivo).assertIsDisplayed()
        assertTrue("mai chiesto ad Android", permessi.chiesti.isEmpty())
    }

    @Test
    fun `una frase a metà si ritrova toccando la barra, e una mandata va a Filo`() {
        accendi()
        scrivi("quanto costa rifare il b")
        esci()
        rientra()
        assertEquals("la barra torna vuota", "", servizi.bozza.contenuto.value.testo)
        barra.performClick()
        siVede("Tutte le app")
        siVede("quanto costa rifare il b")
        riga("quanto costa rifare il b").performClick()
        schermo.waitForIdle()
        scrivi("agno?")
        riga("Chiedi a Filo").assertIsSelected()
        barra.performImeAction()
        aspetta("la domanda") { domande.mandate.map { it.testo } == listOf("quanto costa rifare il bagno?") }
        aspettaScelta(Gesto.CHIESTA)
        assertEquals(listOf(Gesto.ABBANDONATA to "quanto costa rifare il b", Gesto.CHIESTA to "quanto costa rifare il bagno?"), scelte().map { it.scelta to it.frase })
        barra.performClick()
        riga("quanto costa rifare il b").assertDoesNotExist()
    }

    @Test
    fun `una frase a metà resta finché non la si riprende, qualunque cosa si lasci dopo`() {
        // Così le righe si rifanno nell'istante in cui la barra si svuota: è il caso in cui la frase potrebbe mancare.
        servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca), CoroutineScope(SupervisorJob() + Dispatchers.Unconfined))
        accendi()
        val frasi = listOf("scrivi alla signora Bruni che il furgone non parte e", "compra il latte e")
        barra.performClick()
        for (frase in frasi) {
            scrivi(frase)
            esci()
            rientra()
            riga(frase).assertIsDisplayed()
        }
        for (lettere in listOf("wh", "map")) {
            scrivi(lettere)
            schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
            barra.performClick()
            riga(lettere).assertIsDisplayed()
            for (frase in frasi) riga(frase).assertIsDisplayed()
        }
        riga("wh").assertDoesNotExist()
        riga(frasi[0]).performClick()
        assertEquals(frasi[0], servizi.bozza.contenuto.value.testo)
        barra.performTextClearance()
        riga(frasi[0]).assertDoesNotExist()
        riga(frasi[1]).assertIsDisplayed()
    }

    @Test
    fun `una domanda col modello scelto dal menu segue la stessa strada, e una chiave lasciata nella barra non resta scritta`() {
        accendi()
        val chiave = "sk-ant-api03-" + "x1Y2".repeat(6)
        scrivi("la mia chiave è $chiave")
        esci()
        rientra()
        barra.performClick()
        riga("la mia chiave è [chiave tolta]").assertIsDisplayed()
        scrivi("una difficile")
        domande.menu.value = Menu("Chiedi a Filo", voci = listOf(VoceDiMenu("Con l'altro modello") { runBlocking { domande.manda(servizi.bozza.prendi()) } }))
        schermo.waitForIdle()
        riga("Chiedi a Filo").performTouchInput { longClick() }
        riga("Con l'altro modello").performClick()
        assertEquals(listOf("una difficile"), domande.mandate.map { it.testo })
        assertEquals("la risposta arriva nel filo", Navigazione.FILO, servizi.navigazione.pila.value.last().schermata)
        aspettaScelta(Gesto.CHIESTA)
        val scritti = scelte().map { it.frase } + app.dataDir.walkTopDown().filter { it.isFile }.map { it.readText(Charsets.ISO_8859_1) }
        assertFalse(scritti.any { chiave in it.orEmpty() })
    }

    @Test
    fun `una ricerca a vuoto si registra com'era, anche cancellata lettera per lettera o seguita da un'altra`() {
        accendi()
        fun cambia(testo: String) {
            barra.performTextReplacement(testo)
            aspetta("i risultati di «$testo»") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
            schermo.waitForIdle()
        }
        for (n in (1..8) + (7 downTo 0)) cambia("fratello".take(n))
        for (n in (1..7) + (6 downTo 1)) cambia("bolletta".take(n))
        cambia("mappe")
        // Corretta e trovata: non era andata a vuoto.
        cambia("mappe finxyz")
        cambia("mappe finte")
        riga("Mappe finte").performClick()
        aspettaScelta(Gesto.APERTA)
        assertEquals(listOf(Gesto.ABBANDONATA to "fratello", Gesto.ABBANDONATA to "bollett", Gesto.APERTA to "mappe finte"), scelte().map { it.scelta to it.frase })
    }

    @Test
    fun `nascosta sparisce, e si ritrova col nome intero o annullando dal filo`() {
        accendi()
        scrivi("mappe")
        riga("Mappe finte").performTouchInput { longClick() }
        riga("Non mostrarlo più").performClick()
        aspetta("nascosta") { cercatore.righe.value.esito?.risultati?.isEmpty() == true }
        riga("Mappe finte").assertDoesNotExist()
        scrivi(" finte")
        riga("nascosto").assertIsDisplayed()
        runBlocking { filo.annulla(filo.eventi.single().id) }
        barra.performTextClearance()
        scrivi("mappe")
        riga("Mappe finte").assertIsSelected()
    }

    @Test
    fun `le chat vengono dalle app e dalle notifiche, e una persona con la sua chat è una riga sola`() {
        telefono.scorciatoia("com.whatsapp", "g1", "Calcetto prova", chat = true)
        telefono.scorciatoia("com.whatsapp", "g2", "Giulia Bruni", chat = true)
        telefono.scorciatoia("finta.mappe", "casa", "Portami a casa")
        fun notifica(chat: String, coperta: Boolean = false) = RigaNotifica(
            chiave = chat, pacchetto = "com.whatsapp", canale = null, conversazione = chat, mittente = "Persona Inventata", titolo = "titolo segreto", testo = "testo segreto",
            coperta = coperta, quando = System.currentTimeMillis(),
        )
        runBlocking { listOf(notifica("Turni prova"), notifica("Codice prova", coperta = true), notifica("Calcetto prova")).forEach { servizi.archivio.notifiche().aggiungi(it) } }
        accendi()
        aspetta("le chat") { cercatore.cheSiChiama("Turni prova") != null && cercatore.cheSiChiama("Portami a casa") != null }
        val voci = runBlocking { servizi.ricerca.leggi() }
        assertEquals(setOf("Calcetto prova", "Turni prova", "Giulia Bruni"), voci.filter { it.fonte == FonteChat.NOME }.map { it.nome }.toSet())
        assertFalse("il testo delle notifiche non entra", voci.any { "segreto" in "$it" })
        scrivi("giulia")
        riga("Giulia Bruni").assertIsSelected()
        barra.performTextClearance()
        scrivi("calcetto")
        // Qui Android non sa aprire la chat esatta: si apre la sua app.
        barra.performImeAction()
        assertEquals("com.whatsapp", partito?.component?.packageName)
    }

    @Test
    fun `ciò che non si apre lo dice, e un risultato lasciato sulla barra diventa l'argomento`() {
        accendi()
        shadowOf(app).checkActivities(true)
        shadowOf(app.packageManager).removePackage("finta.mappe")
        scrivi("mappe")
        riga("Mappe finte").performClick()
        assertEquals(Cercatore.NON_SI_APRE, ShadowToast.getTextOfLatestToast())
        assertEquals("il testo resta per riprovare", "mappe", servizi.bozza.contenuto.value.testo)
        riga("Mappe finte").performTouchInput { longClick() }
        riga("Informazioni").assertIsDisplayed()
        schermo.onAllNodes(hasText("Chiedi a Filo"))[1].performClick()
        aspetta("solo l'argomento") { servizi.bozza.contenuto.value.let { it.testo.isEmpty() && it.allegati == listOf(Allegato.Testo("Mappe finte")) } }
        assertEquals(Navigazione.CASA, servizi.navigazione.pila.value.last().schermata)
    }
}
