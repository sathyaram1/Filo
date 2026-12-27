package red.filo.app.aree.file

import android.app.Activity
import android.app.Application
import android.app.PendingIntent
import android.content.Intent
import android.os.Looper
import androidx.activity.compose.setContent
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import java.io.IOException
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI
import java.time.LocalDate
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.ricerca.Cercatore
import red.filo.app.aree.ricerca.NomiVisibili
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.aree.ricerca.Rubrica
import red.filo.app.aree.ricerca.TelefonoDiProva
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.componenti.SCRIVI_A_FILO
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.CasaFinta
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ServiziFinti

/** Foto e file cercati dalla barra, con la ricerca vera e un telefono inventato. In nessuna prova deve uscire qualcosa in rete. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi", shadows = [NomiVisibili::class])
class FileNellaRicercaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val oggi = LocalDate.now()
    private val file = FileDiProva(app)
    private val servizi = ServiziFinti(app, listOf(CasaFinta, Ricerca, File))
    private val filo get() = servizi.filo as FiloFinto
    private val trovafile get() = File.trovafile(servizi)
    private val cercatore get() = servizi.aree.risultati as Cercatore

    private val rete = object : ProxySelector() {
        val uscite = java.util.concurrent.CopyOnWriteArrayList<URI>()
        override fun select(uri: URI): List<Proxy> = listOf(Proxy.NO_PROXY).also { uscite += uri }
        override fun connectFailed(uri: URI?, dove: SocketAddress?, perche: IOException?) = Unit
    }
    private val diPrima = ProxySelector.getDefault()

    @Before
    fun prepara() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        ProxySelector.setDefault(rete)
    }

    @After
    fun chiudi() {
        ProxySelector.setDefault(diPrima)
        servizi.ambito.cancel()
        assertEquals("niente è uscito dal telefono", emptyList<URI>(), rete.uscite)
    }

    private fun accendi(foto: StatoPermesso? = StatoPermesso.DATO, documenti: StatoPermesso? = StatoPermesso.DATO) {
        TelefonoDiProva(app).apply {
            installa("Foto", "finta.foto")
            installa("Mappe finte", "finta.mappe")
            rubrica.aggiungi("bruni", "Giulia Bruni", Rubrica.NUMERO to "+39 333 1112223")
        }
        file.siVede = { f -> servizi.permessi.stati[Permesso.FOTO_E_FILE] == StatoPermesso.DATO || (f.daVedere && servizi.permessi.stati[Permesso.FOTO] == StatoPermesso.DATO) }
        servizi.permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        foto?.let { servizi.permessi.stati[Permesso.FOTO] = it }
        documenti?.let { servizi.permessi.stati[Permesso.FOTO_E_FILE] = it }
        servizi.aree.avvia()
        schermo.runOnUiThread {
            schermo.activity.setContent {
                AmbienteFilo(servizi.bozza) {
                    val pila by servizi.navigazione.pila.collectAsState()
                    servizi.aree.schermate.first { it.nome == pila.last().schermata }.contenuto(pila.last().argomento)
                }
            }
        }
        aspetta("le fonti") { cercatore.cheSiChiama("Giulia Bruni") != null }
        aspetta("l'elenco dei file") { trovafile.indice.adessoCe != null }
        aspetta("i testi nuovi") { trovafile.indice.aChePunto().let { (letti, tutti) -> letti == tutti } }
    }

    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private val barra get() = schermo.onNodeWithContentDescription(SCRIVI_A_FILO)
    private fun riga(testo: String) = schermo.onNodeWithText(testo)
    private fun siLegge(testo: String) = schermo.onAllNodes(hasText(testo)).fetchSemanticsNodes().isNotEmpty()
    private fun vediRiga(testo: String) = aspetta("«$testo»") { siLegge(testo) }
    private fun sparisce(testo: String) = aspetta("via «$testo»") { !siLegge(testo) }
    private val partito: Intent? get() = shadowOf(app).nextStartedActivity

    private fun scrivi(testo: String) {
        barra.performTextReplacement(testo)
        aspetta("i risultati di «$testo»") { cercatore.righe.value.contenuto == servizi.bozza.contenuto.value }
        schermo.waitForIdle()
    }

    private fun premi(testo: String, voce: String) {
        riga(testo).performTouchInput { longClick() }
        riga(voce).performClick()
        schermo.waitForIdle()
    }

    @Test
    fun `chi cerca un pdf dà il permesso da lì, e la stessa frase lo trova dal testo e lo apre`() {
        file.metti("documento(3).pdf", oggi.minusDays(1), byte = FileDiProva.pdf("Condominio di via Verdi\nConsuntivo 2026", conMappa = true))
        file.metti("DOC_1226.pdf", oggi.minusDays(1), byte = FileDiProva.pdf("Preventivo ringhiera"))
        accendi(foto = null, documenti = null)
        scrivi("mappe")
        assertFalse("chi non cerca file non se lo sente chiedere", siLegge("${Permesso.FOTO_E_FILE.motivo} · restano sul telefono"))
        scrivi("consuntivo")
        riga("${Permesso.FOTO_E_FILE.motivo} · restano sul telefono").performClick()
        vediRiga("documento(3).pdf")
        assertEquals(listOf(Permesso.FOTO_E_FILE), servizi.permessi.chiesti)
        assertEquals("la frase non va riscritta", "consuntivo", servizi.bozza.contenuto.value.testo)
        aspetta("il testo letto") { siLegge("«…via Verdi Consuntivo 2026»") }
        assertFalse(siLegge("DOC_1226.pdf"))
        riga("documento(3).pdf").assertIsSelected()
        barra.performImeAction()
        val apre = partito!!
        assertEquals(Intent.ACTION_VIEW to "application/pdf", apre.action to apre.type)
        assertTrue("l'app che lo apre lo può leggere", apre.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
    }

    @Test
    fun `mandata via due volte la proposta non torna, resta nella pagina di Filo e dal filo si rimette`() {
        accendi(foto = null, documenti = null)
        val proposta = "${Permesso.FOTO.motivo} · restano sul telefono"
        for (frase in listOf("foto di ieri", "foto di sabato")) {
            scrivi(frase)
            riga(proposta).performTouchInput { swipeRight() }
            sparisce(proposta)
            scrivi("")
            if (frase == "foto di ieri") scrivi("foto di oggi").also { vediRiga(proposta) }
        }
        aspetta("lo dice nel filo") { filo.eventi.isNotEmpty() }
        scrivi("foto di lunedì")
        assertFalse(siLegge(proposta))
        assertTrue("dalla pagina di Filo si può ancora", servizi.aree.vociDiPagina.single().menu().any { it.testo == Permesso.FOTO.motivo })
        runBlocking { filo.annulla(filo.eventi.single().id) }
        vediRiga(proposta)
        assertTrue("mai chiesto ad Android", servizi.permessi.chiesti.isEmpty())
    }

    @Test
    fun `con solo alcune foto si cercano quelle e si offre di aggiungerne, e un permesso tolto fa sparire tutto`() {
        val data = file.metti("IMG_1.jpg", oggi, "DCIM/Camera/")
        file.metti("IMG_2.jpg", oggi, "DCIM/Camera/")
        file.metti("referto.pdf", oggi, byte = FileDiProva.pdf("Esame del sangue"))
        accendi(documenti = null)
        file.siVede = { it === data }
        servizi.permessi.stati[Permesso.FOTO] = StatoPermesso.IN_PARTE
        servizi.permessi.risposta = StatoPermesso.IN_PARTE
        trovafile.indice.guardaPresto()
        aspetta("solo quella") { trovafile.indice.quanti.value == 1 }
        scrivi("foto di oggi")
        riga("IMG_1.jpg").assertIsDisplayed()
        assertFalse(siLegge("IMG_2.jpg"))
        file.siVede = { it.daVedere }
        riga(Trovafile.SOLO_QUELLE).performClick()
        vediRiga("IMG_2.jpg")

        // L'accesso a tutti i file apre anche le altre foto: la scelta di prima vale ancora.
        file.metti("IMG_3.jpg", oggi, "DCIM/Camera/")
        file.siVede = { true }
        servizi.permessi.stati[Permesso.FOTO_E_FILE] = StatoPermesso.DATO
        trovafile.indice.guardaPresto()
        scrivi("referto")
        vediRiga("referto.pdf")
        scrivi("foto di oggi")
        assertFalse("una foto non data resta fuori", siLegge("IMG_3.jpg"))

        aspetta("letto") { trovafile.indice.aChePunto() == 1 to 1 }
        servizi.permessi.stati.keys.removeAll(setOf(Permesso.FOTO, Permesso.FOTO_E_FILE))
        file.siVede = { false }
        scrivi("referto di oggi")
        sparisce("referto.pdf")
        aspetta("dimenticato") { runBlocking { servizi.archivio.testiDeiFile().tutti() }.isEmpty() }
        vediRiga("${Permesso.FOTO_E_FILE.motivo} · restano sul telefono")
    }

    @Test
    fun `rinominato si trova col nome nuovo, un nome preso riceve un numero, e si annulla`() {
        file.metti("documento(3).pdf", oggi)
        file.metti("Consuntivo.pdf", oggi.minusDays(3))
        accendi()
        scrivi("pdf di oggi")
        premi("documento(3).pdf", "Rinomina")
        val campo = schermo.onNodeWithContentDescription("Nome nuovo")
        assertEquals("l'estensione non si tocca", 1, schermo.onAllNodes(hasText("documento(3)")).fetchSemanticsNodes().size)
        campo.performTextReplacement("  ")
        campo.performImeAction()
        assertEquals("documento(3).pdf", file.file[0].nome)
        campo.performTextReplacement(" Consuntivo?")
        campo.performImeAction()
        vediRiga("Consuntivo (1).pdf")
        assertEquals(listOf("Consuntivo (1).pdf", "Consuntivo.pdf"), file.file.map { it.nome })
        assertEquals("si torna alla ricerca di prima", "pdf di oggi", servizi.bozza.contenuto.value.testo)
        riga("Rinominato in Consuntivo (1).pdf · Annulla").performClick()
        vediRiga("documento(3).pdf")
        assertEquals("documento(3).pdf", file.file[0].nome)
        sparisce("Rinominato in Consuntivo (1).pdf · Annulla")
        schermo.waitForIdle()

        premi("documento(3).pdf", "Rinomina")
        schermo.onNodeWithContentDescription("Nome nuovo").apply { performTextReplacement("Spese"); performImeAction() }
        vediRiga("Spese.pdf")
        file.metti("documento(3).pdf", oggi)
        assertEquals("il nome di prima adesso è di un altro", EsitoAnnulla.NON_RIUSCITA, runBlocking { filo.annulla(filo.eventi.last().id) })
        assertEquals("Spese.pdf", file.file[0].nome)
    }

    @Test
    fun `se Android vuole il sì dell'utente, un no lascia tutto com'era`() {
        file.metti("IMG_1.jpg", oggi, "DCIM/Camera/")
        file.vuoleUnSi = true
        file.domanda = PendingIntent.getActivity(app, 0, Intent("finta.domanda"), PendingIntent.FLAG_IMMUTABLE)
        accendi(documenti = null)
        scrivi("foto di oggi")
        premi("IMG_1.jpg", "Rinomina")
        val campo = schermo.onNodeWithContentDescription("Nome nuovo")
        var domande: org.robolectric.shadows.ShadowActivity.IntentSenderRequest? = null
        fun rispondi(esito: Int) {
            campo.performTextReplacement("Ringhiera")
            campo.performImeAction()
            val prima = domande
            aspetta("la domanda") { shadowOf(schermo.activity).lastIntentSenderRequest != prima }
            domande = shadowOf(schermo.activity).lastIntentSenderRequest
            if (esito == Activity.RESULT_OK) file.vuoleUnSi = false
            schermo.runOnUiThread { schermo.activity.activityResultRegistry.dispatchResult(domande!!.requestCode, esito, null) }
            schermo.waitForIdle()
        }
        rispondi(Activity.RESULT_CANCELED)
        assertEquals("IMG_1.jpg", file.file[0].nome)
        assertTrue("e nel filo non c'è niente", filo.eventi.isEmpty())
        rispondi(Activity.RESULT_OK)
        vediRiga("Ringhiera.jpg")
        assertEquals("Ringhiera.jpg", file.file[0].nome)
    }

    @Test
    fun `un file nuovo si trova in pochi secondi col suo testo, e uno cancellato sparisce e lo dice`() {
        accendi()
        scrivi("bolletta")
        vediRiga("Non trovo documenti con “bolletta” fra i file del telefono")
        scrivi("")
        val arrivo = System.nanoTime()
        val nuovo = file.metti("DOC_77.pdf", oggi, byte = FileDiProva.pdf("Bolletta della luce, totale 84 euro"))
        file.avvisa()
        aspetta("letto") { trovafile.tutti("bolletta").second.file.isNotEmpty() }
        val secondi = (System.nanoTime() - arrivo) / 1e9
        println("FILE NUOVO: trovato dal testo dopo %.1f s".format(secondi))
        assertTrue("$secondi s", secondi < 5)
        scrivi("bolletta")
        vediRiga("DOC_77.pdf")

        // Cancellato da un'altra app, e Filo ancora non lo sa.
        file.file -= nuovo
        riga("DOC_77.pdf").performClick()
        assertEquals(Trovafile.NON_CE_PIU, ShadowToast.getTextOfLatestToast())
        assertNull(partito)
        sparisce("DOC_77.pdf")
        aspetta("anche dal telefono") { runBlocking { servizi.archivio.testiDeiFile().tutti() }.isEmpty() }
    }

    @Test
    fun `spento non resta niente, e chi cerca un file può riaccenderlo da lì`() {
        file.metti("referto.pdf", oggi, byte = FileDiProva.pdf("Esame del sangue"))
        accendi()
        val voce = servizi.aree.vociDiPagina.single()
        runBlocking { voce.alTocco() }
        aspetta("cancellato") { trovafile.indice.adessoCe == null && runBlocking { servizi.archivio.testiDeiFile().tutti() }.isEmpty() }
        scrivi("referto")
        assertFalse(siLegge("referto.pdf"))
        riga(Trovafile.SPENTA).performClick()
        vediRiga("referto.pdf")
    }

    @Test
    fun `nascosto non torna nemmeno dopo aver spento e riacceso, e dal filo si rimette`() {
        file.metti("referto.pdf", oggi, byte = FileDiProva.pdf("Esame del sangue"))
        accendi()
        scrivi("pdf di oggi")
        premi("referto.pdf", "Non mostrarlo più")
        sparisce("referto.pdf")
        aspetta("il testo se ne va") { runBlocking { servizi.archivio.testiDeiFile().tutti() }.isEmpty() }
        assertFalse("il filo non ne dice il nome", "referto" in "${filo.cose}")
        servizi.impostazioni.scrivi(File.ACCESO, false)
        aspetta("spento") { !trovafile.indice.acceso }
        servizi.impostazioni.scrivi(File.ACCESO, true)
        aspetta("riacceso") { trovafile.indice.adessoCe != null }
        scrivi("pdf")
        assertFalse(siLegge("referto.pdf"))
        runBlocking { filo.annulla(filo.eventi.single().id) }
        vediRiga("referto.pdf")
    }

    @Test
    fun `app e persone restano davanti, e di tante foto se ne vede qualcuna con l'elenco intero a un tocco`() {
        for (n in 1..9) file.metti("IMG_$n.jpg", oggi, "DCIM/Camera/", ora = n)
        file.metti("lettera Bruni.pdf", oggi)
        accendi()
        scrivi("foto")
        assertEquals("«foto» da sola apre l'app", "Foto", cercatore.righe.value.accesa?.nome)
        scrivi("bruni")
        assertEquals("Giulia Bruni", cercatore.righe.value.accesa?.nome)
        riga("lettera Bruni.pdf").assert(!isSelected())
        scrivi("foto di oggi")
        riga("IMG_9.jpg").assert(!isSelected())
        riga("Chiedi a Filo").assertIsSelected()
        assertFalse(siLegge("IMG_1.jpg"))
        riga("Altre 4 foto di oggi").performClick()
        vediRiga("IMG_1.jpg")
        riga("Foto di oggi · 9").assertIsDisplayed()

        // Dall'elenco «Chiedi a Filo» torna alla barra, con la sola foto.
        riga("IMG_1.jpg").performTouchInput { longClick() }
        riga("Chiedi a Filo").performClick()
        aspetta("in barra") { servizi.navigazione.pila.value.size == 1 }
        val foto = servizi.bozza.contenuto.value
        assertEquals("" to listOf("IMG_1.jpg"), foto.testo to foto.allegati.map { (it as Allegato.Immagine).nome })
    }

    @Test
    fun `chiesto a Filo a parole, li mostra senza dire al modello come si chiamano`() {
        file.metti("referto_segreto.pdf", oggi)
        accendi()
        val intesa = runBlocking { servizi.aree.capisci("mostrami il pdf di oggi") }!!
        assertEquals(TROVA_FILE, intesa.azione.nome)
        val esito = runBlocking { intesa.azione.esegui(intesa.argomenti) }
        assertFalse("segreto" in esito.frase)
        vediRiga("referto_segreto.pdf")
        assertNull("il resto lo capisce il modello", runBlocking { servizi.aree.capisci("mostrami come si fa un pdf") })
        assertTrue("un file che non c'è si dice", "Non trovo" in runBlocking { intesa.azione.esegui(JSONObject().put("frase", "pdf della patente")) }.frase)
    }
}
