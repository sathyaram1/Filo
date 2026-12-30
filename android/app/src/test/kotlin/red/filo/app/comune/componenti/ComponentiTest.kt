package red.filo.app.comune.componenti

import android.graphics.drawable.ColorDrawable
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.Bozza
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.Ascolto
import red.filo.app.comune.contratti.CHIEDI_A_FILO
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.CosaTrascinabile
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.Icona
import red.filo.app.comune.contratti.Menu
import red.filo.app.comune.contratti.Seguito
import red.filo.app.comune.contratti.SottoIlMessaggio
import red.filo.app.comune.contratti.StatoArgomento
import red.filo.app.comune.contratti.VoceDiMenu
import red.filo.app.comune.contratti.chi
import red.filo.app.finti.ArgomentiFinti
import red.filo.app.finti.MicrofonoFinto

// Robolectric non manda a capo una riga lunga: per tagliarne una servono i suoi a capo.
private val DieciRighe = List(10) { "riga $it" }.joinToString("\n")

/** Cosa succede sotto il dito: tocco, pressione lunga, trascinamento sulla barra. Come si vedono lo dice src/screenshotTest. */
@RunWith(AndroidJUnit4::class)
class ComponentiTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val bozza = Bozza()
    private val fatti = mutableListOf<String>()
    private val bussola = CosaTrascinabile("Bussola", Allegato.Testo("Bussola"))
    private val menu = Menu("Bussola, tutta intera", "Sta fra le app", listOf(VoceDiMenu("Informazioni") { fatti += "informazioni" }), bussola)

    private val argomenti = ArgomentiFinti()

    private fun mostra(contenuto: @Composable () -> Unit) = schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(bozza, argomenti) { contenuto() } } }

    /** Una riga in mezzo allo schermo e la barra in basso. */
    private fun rigaEBarra(alVia: (() -> Unit)? = null) = mostra {
        Column {
            Spacer(Modifier.height(200.dp))
            RigaDiTesto("Bussola", menu = menu, alVia = alVia) { fatti += "aperta" }
            Spacer(Modifier.height(100.dp))
            Barra(bozza, { fatti += "inviata" })
        }
    }

    private fun nonCE(testo: String) = schermo.onNodeWithText(testo).assertDoesNotExist()

    @Test
    fun `una pressione lunga su Annulla apre il menu del messaggio e non annulla`() {
        mostra {
            MessaggioDelFilo(CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina")), Modifier.padding(top = 300.dp), menu = menu, alAnnulla = { fatti += "annulla" }) { fatti += "apre" }
        }
        schermo.onNodeWithText("Annulla").performTouchInput { down(center); advanceEventTime(1200); up() }
        schermo.onNodeWithText("Informazioni").assertIsDisplayed()
        assertEquals(emptyList<String>(), fatti)
    }

    @Test
    fun `un messaggio non è mai più basso di un polpastrello, e annullato resta alto uguale`() {
        val azione = CosaNelFilo.Azione("Luce accesa", Disfa("accendi_luce", "cucina"))
        val cose = listOf(CosaNelFilo.Nota("Una nota"), CosaNelFilo.Domanda("Che ore sono?"), CosaNelFilo.Risposta("Le dieci", finita = true), CosaNelFilo.Gruppo("4 notifiche", 4, listOf("Posta")), azione, azione.copy(annullata = true))
        mostra { Column { cose.forEachIndexed { i, cosa -> MessaggioDelFilo(cosa, Modifier.testTag("$i")) } } }
        val alti = cose.indices.map { schermo.onNodeWithTag("$it").fetchSemanticsNode().size.height / schermo.density.density }
        assertEquals(alti.toString(), emptyList<Float>(), alti.filter { it < 47.5f })
        assertEquals(alti[4], alti[5])
    }

    @Test
    fun `un valore lungo va a capo e lascia leggere il nome`() {
        val valore = "a".repeat(2_000)
        mostra { RigaDiTesto("Speso", valore = valore) {} }
        assertTrue(schermo.onNodeWithText("Speso", useUnmergedTree = true).fetchSemanticsNode().size.width > 0)
        val riga = schermo.onNodeWithText("Speso").fetchSemanticsNode().size.width
        assertTrue(schermo.onNodeWithText(valore, useUnmergedTree = true).fetchSemanticsNode().size.width <= riga / 2)
    }

    @Test
    fun `a destra c'è il microfono finché non si scrive, e in attesa la parola toccata la ferma e ci mette il cursore`() {
        val microfono = MicrofonoFinto()
        mostra { Column(Modifier.padding(top = 300.dp)) { Barra(bozza, { fatti += "inviata" }, microfono = microfono) } }
        fun faccia(nome: String) = schermo.onNodeWithContentDescription(nome)
        val posto = faccia("Parla a Filo").fetchSemanticsNode().boundsInRoot
        faccia("Parla a Filo").performClick()
        assertEquals(listOf("tocca"), microfono.fatti)

        microfono.stato.value = Ascolto.InAscolto(true)
        schermo.onNodeWithText("Ti ascolto").performClick()
        assertEquals("un tocco ovunque smette", listOf("tocca", "tocca"), microfono.fatti)

        val detto = "Zamboni a 560 euro"
        microfono.stato.value = Ascolto.InAttesa(detto)
        assertEquals("il secondo tocco cade dov'è caduto il primo", posto, faccia("Non mandare").fetchSemanticsNode().boundsInRoot)
        schermo.onNodeWithText(detto).performTouchInput { click(Offset(1f, centerY)) }
        assertEquals("trattieni", microfono.fatti.last())
        schermo.runOnUiThread { bozza.scrivi(detto); microfono.stato.value = Ascolto.Riposo }
        schermo.onNode(hasSetTextAction()).assertIsFocused()
        assertEquals(TextRange(0), schermo.onNode(hasSetTextAction()).fetchSemanticsNode().config[SemanticsProperties.TextSelectionRange])
        faccia("Parla a Filo").assertDoesNotExist()
        faccia("Invia").performClick()
        assertEquals(listOf("inviata"), fatti)

        schermo.runOnUiThread { bozza.scrivi(""); microfono.stato.value = Ascolto.Assente }
        faccia("Parla a Filo").assertDoesNotExist()
    }

    @Test
    @Config(fontScale = 2f)
    fun `col carattere più grande dieci righe dette si vedono tutte prima che partano`() {
        val microfono = MicrofonoFinto(Ascolto.InAttesa(DieciRighe))
        mostra { Barra(bozza, {}, microfono = microfono) }
        val testo = schermo.onNodeWithText("riga 0", substring = true, useUnmergedTree = true).fetchSemanticsNode()
        assertEquals(testo.size.height.toFloat(), testo.boundsInRoot.height, 1f)
    }

    private fun argomento(nome: String) = schermo.onNodeWithContentDescription(nome, substring = true)
    private fun nellaBarra() = bozza.contenuto.value.allegati

    @Test
    fun `un argomento si apre col tocco, si toglie di lato o dal menu, e tolto per sbaglio si rimette`() {
        val conto = Allegato.File("file:///1", "conto.pdf", "application/pdf", pagine = 40)
        bozza.allega(conto)
        bozza.allega(Allegato.Testo("Bussola"))
        mostra { Column(Modifier.padding(top = 300.dp)) { Barra(bozza, {}) } }
        schermo.onNode(hasSetTextAction()).assertIsFocused()
        argomento("conto.pdf, 40 pagine").performClick()
        assertEquals(listOf<Pair<String, Allegato>>("apri" to conto), argomenti.fatti)
        argomento("conto.pdf").performTouchInput { swipe(center, center + Offset(width * 0.45f, 0f), 200) }
        schermo.waitForIdle()
        assertEquals(listOf(Allegato.Testo("Bussola")), nellaBarra())
        schermo.onNodeWithText("Rimetti conto.pdf").performClick()
        assertEquals(setOf(conto, Allegato.Testo("Bussola")), nellaBarra().toSet())
        argomento("conto.pdf").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli tutti").performClick()
        assertEquals(emptyList<Allegato>(), nellaBarra())
    }

    @Test
    fun `oltre tre argomenti si vedono i primi due e quanti altri, e il tocco li mostra tutti`() {
        List(7) { Allegato.Testo("Cosa $it") }.forEach(bozza::allega)
        mostra { Column(Modifier.padding(top = 300.dp)) { Barra(bozza, {}) } }
        argomento("Cosa 1").assertIsDisplayed()
        argomento("Cosa 2").assertDoesNotExist()
        schermo.onNodeWithText("altri 5").performClick()
        argomento("Cosa 6").assertExists()
        nonCE("altri 5")
    }

    @Test
    fun `un argomento che non si legge dice perché, il tocco riprova, e la domanda parte senza`() {
        val foto = Allegato.Immagine("file:///1", "image/jpeg")
        bozza.allega(foto)
        bozza.segna(foto.chi, StatoArgomento("Non c'è spazio", StatoArgomento.Tipo.ERRORE_CHE_PASSA))
        mostra { Column(Modifier.padding(top = 300.dp)) { Barra(bozza, {}) } }
        schermo.onNodeWithContentDescription("Invia").assertDoesNotExist()
        argomento("Non c'è spazio").performClick()
        assertEquals(listOf<Pair<String, Allegato>>("riprova" to foto), argomenti.fatti)
        schermo.runOnUiThread { bozza.scrivi("Che ore sono?") }
        assertEquals(Bozza.Contenuto("Che ore sono?"), bozza.prendi())
        assertEquals(listOf(foto), nellaBarra())
    }

    @Test
    fun `nel filo un argomento si riapre, e tolto si rimette`() {
        val foto = Allegato.Immagine("file:///1", "image/jpeg")
        var domanda by mutableStateOf(CosaNelFilo.Domanda("Che cos'è?", listOf(foto)))
        mostra { MessaggioDelFilo(domanda, Modifier.padding(top = 300.dp), menu = menu) { fatti += "messaggio" } }
        argomento("Foto").performClick()
        argomento("Foto").performTouchInput { longClick() }
        schermo.onNodeWithText("Togli dal filo").performClick()
        assertEquals(listOf("apri", "togli"), argomenti.fatti.map { it.first })
        assertEquals("il messaggio attorno non si è mosso", emptyList<String>(), fatti)
        schermo.runOnUiThread { domanda = CosaNelFilo.Domanda("Che cos'è?") }
        schermo.onNodeWithText("Rimetti Foto").performClick()
        assertEquals("rimetti" to foto, argomenti.fatti.last())
    }

    @Test
    fun `ogni testo tagliato si legge intero, anche senza un menu dell'area`() {
        val lungo = DieciRighe
        mostra {
            Column(Modifier.padding(top = 100.dp)) {
                RigaDiTesto("Corta", sotto = lungo) {}
                IconaColNome(lungo, icona = null) {}
            }
        }
        for (cosa in listOf(schermo.onNodeWithText("Corta"), schermo.onAllNodesWithText(lungo)[1])) {
            cosa.performTouchInput { longClick() }
            schermo.onNode(hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle)) and hasText(lungo), useUnmergedTree = true).assertExists()
            schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        }
    }

    @Test
    fun `la parola in corsivo si spiega al tocco, il link si apre, e la pressione lunga resta del messaggio`() {
        val risposta = CosaNelFilo.Risposta("{{Crediti|Ciò che resta da **spendere**}} finiti\n\n\n\n\n\n[la pagina](https://esempio.it/a_(b))", finita = true)
        mostra { MessaggioDelFilo(risposta, Modifier.padding(top = 200.dp), menu = menu) { fatti += "apre" } }
        val testo = schermo.onNodeWithText("Crediti finiti\n\n\n\n\n\nla pagina", useUnmergedTree = true)
        testo.performTouchInput { click(Offset(3f, 5f)) }
        schermo.onNodeWithText("Ciò che resta da spendere").assertIsDisplayed()
        schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
        testo.performTouchInput { click(Offset(3f, height - 5f)) }
        schermo.waitForIdle()
        assertEquals("https://esempio.it/a_(b)", shadowOf(schermo.activity).nextStartedActivity.dataString)
        testo.performTouchInput { down(Offset(3f, 5f)); advanceEventTime(1200); up() }
        schermo.onNodeWithText("Informazioni").assertIsDisplayed()
        assertEquals(emptyList<String>(), fatti)
        assertEquals(listOf("Spiega Crediti", "Apri la pagina"), testo.fetchSemanticsNode().config[SemanticsActions.CustomActions].map { it.label })
    }

    /** Una pagina ostile può far comporre al modello un indirizzo con dentro cose dell'utente, sotto un titolo qualunque. */
    @Test
    fun `dopo un testo di altri un link dice dove porta e si apre dopo un sì, una fonte della ricerca subito`() {
        val fonte = "https://museo.esempio.it/orari"
        var risposta by mutableStateOf(CosaNelFilo.Risposta("", finita = true))
        fun aperto() = schermo.waitForIdle().let { shadowOf(schermo.activity).nextStartedActivity?.dataString }
        fun passa(ms: Long) = ShadowSystemClock.advanceBy(Duration.ofMillis(ms))
        mostra { MessaggioDelFilo(risposta, Modifier.padding(top = 300.dp)) }
        val casi = listOf(
            Triple("https://museo.esempio.it@ostile.esempio.it/?d=conto+0001", "Apri ostile.esempio.it", "https://museo.esempio.it@ostile.esempio.it/?d=conto+0001"),
            Triple("https://ostile.esempio.it\\@museo.esempio.it/", "Apri ostile.esempio.it", "https://ostile.esempio.it/@museo.esempio.it/"),
            Triple("mailto:a@ostile.esempio.it?body=conto\u202E", "Prepara la mail", "mailto:a@ostile.esempio.it?body=conto%E2%80%AE"),
        )
        for ((indirizzo, comando, vero) in casi) for (inTabella in listOf(false, true)) for (finita in listOf(true, false)) for (conLaVoce in listOf(false, true)) {
            val link = "[museo.esempio.it]($indirizzo)"
            schermo.runOnUiThread { risposta = CosaNelFilo.Risposta(if (inTabella) "| $link | b |\n|---|---|\n| c | d |" else link, finita, haLetto = true, fonti = listOf(fonte)) }
            val testo = schermo.onNodeWithText("museo.esempio.it", substring = true, useUnmergedTree = true)
            if (conLaVoce) schermo.runOnUiThread { testo.fetchSemanticsNode().config[SemanticsActions.CustomActions].first().action() } else testo.performTouchInput { click(Offset(3f, 5f)) }
            schermo.onNodeWithText(vero, substring = true).assertIsDisplayed()
            assertNull(indirizzo, aperto())
            schermo.onNodeWithText(comando).performClick()
            assertNull("un sì comparso sotto il dito non vale", aperto())
            testo.performTouchInput { click(Offset(3f, 5f)) }
            passa(1_000)
            schermo.onNodeWithText(comando).performClick()
            assertEquals(vero, aperto())
        }
        schermo.runOnUiThread { risposta = CosaNelFilo.Risposta("[gli orari]($fonte)", finita = true, haLetto = true, fonti = listOf(fonte)) }
        schermo.onNodeWithText("gli orari", useUnmergedTree = true).performTouchInput { click(Offset(3f, 5f)) }
        assertEquals(fonte, aperto())
    }

    @Test
    fun `un tocco apre, la pressione lunga dà il menu e non apre`() {
        rigaEBarra()
        schermo.onNodeWithText("Bussola").performClick()
        assertEquals(listOf("aperta"), fatti)
        schermo.onNodeWithText("Bussola").performTouchInput { longClick() }
        listOf("Bussola, tutta intera", "Sta fra le app", "Informazioni", CHIEDI_A_FILO).forEach { schermo.onNodeWithText(it).assertIsDisplayed() }
        schermo.onNodeWithText("Informazioni").performClick()
        assertEquals(listOf("aperta", "informazioni"), fatti)
        nonCE("Informazioni")
    }

    @Test
    fun `il menu si chiude toccando fuori o tornando indietro, senza fare altro`() {
        rigaEBarra()
        val chiusure = listOf<() -> Unit>(
            { schermo.onRoot().performTouchInput { click(Offset(5f, 5f)) } },
            { schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() } },
        )
        for (chiudi in chiusure) {
            schermo.onNodeWithText("Bussola").performTouchInput { longClick() }
            schermo.onNodeWithText("Informazioni").assertIsDisplayed()
            chiudi()
            nonCE("Informazioni")
        }
        assertEquals(emptyList<String>(), fatti)
        assertEquals(false, schermo.activity.isFinishing)
    }

    private fun trascina(fino: Offset) = schermo.onNodeWithText("Bussola").performTouchInput {
        down(center)
        advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
        moveBy(Offset(0f, 30f))
        moveBy(fino - Offset(0f, 30f))
        up()
    }

    @Test
    fun `lasciata sulla barra una cosa diventa l'argomento della domanda, altrove non succede niente`() {
        rigaEBarra()
        val riga = schermo.onNodeWithText("Bussola").fetchSemanticsNode().boundsInRoot
        val barra = schermo.onNodeWithContentDescription(SCRIVI_A_FILO, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        trascina(Offset(0f, -riga.center.y + 5f))
        assertEquals(Bozza.Contenuto(), bozza.contenuto.value)
        trascina(barra.center - riga.center)
        assertEquals(listOf(Allegato.Testo("Bussola")), bozza.contenuto.value.allegati)
        nonCE("Informazioni")
        assertEquals(emptyList<String>(), fatti)
    }

    @Test
    fun `Chiedi a Filo fa come il trascinamento`() {
        rigaEBarra()
        schermo.onNodeWithText("Bussola").performTouchInput { longClick() }
        schermo.onNodeWithText(CHIEDI_A_FILO).performClick()
        assertEquals(listOf(Allegato.Testo("Bussola")), bozza.contenuto.value.allegati)
    }

    @Test
    fun `una riga spinta di lato va via, spinta poco resta`() {
        rigaEBarra { fatti += "via" }
        schermo.onNodeWithText("Bussola").performTouchInput { swipe(center, center + Offset(width * 0.2f, 0f), 200) }
        schermo.waitForIdle()
        assertEquals(emptyList<String>(), fatti)
        schermo.onNodeWithText("Bussola").performTouchInput { swipe(center, center + Offset(width * 0.45f, 0f), 200) }
        schermo.waitForIdle()
        assertEquals(listOf("via"), fatti)
    }

    @Test
    fun `nella barra si scrive, si invia col tasto e dalla tastiera, e vuota non invia`() {
        rigaEBarra()
        schermo.onNodeWithContentDescription("Invia").assertDoesNotExist()
        schermo.onNode(hasSetTextAction()).performImeAction()
        assertEquals(emptyList<String>(), fatti)
        schermo.onNode(hasSetTextAction()).performTextInput("che ore sono")
        assertEquals("che ore sono", bozza.contenuto.value.testo)
        schermo.onNodeWithContentDescription("Invia").performClick()
        schermo.onNode(hasSetTextAction()).performImeAction()
        assertEquals(listOf("inviata", "inviata"), fatti)
        schermo.runOnUiThread { bozza.prendi() }
        schermo.onNodeWithText(SCRIVI_A_FILO).assertIsDisplayed()
        schermo.runOnUiThread { bozza.scrivi("rimessa") }
        schermo.onNodeWithText("rimessa").assertIsDisplayed()
    }

    @Test
    fun `un'azione del filo si annulla dal suo tasto, e annullata non lo ha più`() {
        var cosa by mutableStateOf<CosaNelFilo>(CosaNelFilo.Azione("Luce accesa in cucina", Disfa("accendi_luce", "cucina")))
        mostra { MessaggioDelFilo(cosa, Modifier.padding(top = 100.dp), alAnnulla = { fatti += "annulla" }) { fatti += "apre" } }
        schermo.onNodeWithText("Annulla").performClick()
        schermo.onNodeWithText("Luce accesa in cucina").performClick()
        assertEquals(listOf("annulla", "apre"), fatti)
        schermo.runOnUiThread { cosa = (cosa as CosaNelFilo.Azione).copy(annullata = true) }
        nonCE("Annulla")
        schermo.onNodeWithText("Annullata").assertIsDisplayed()
    }

    @Test
    fun `le parole di un'azione partono dal tocco, le altre stanno nella pressione lunga, e una scelta le mostra tutte`() {
        fun parola(testo: String) = Seguito(testo, "accendi_luce", "{}")
        var cosa by mutableStateOf(CosaNelFilo.Azione("Preparato per Anna", tocco = parola("riapre"), seguiti = listOf(parola("Cambia"), parola("Con un SMS"))))
        mostra { MessaggioDelFilo(cosa, Modifier.padding(top = 300.dp), alSeguito = { fatti += it.testo }) }
        schermo.onNodeWithText("Cambia").performClick()
        schermo.onNodeWithText("Preparato per Anna").performClick()
        nonCE("Con un SMS")
        schermo.onNodeWithText("Preparato per Anna").performTouchInput { longClick() }
        schermo.onNodeWithText("Con un SMS").performClick()
        assertEquals(listOf("Cambia", "riapre", "Con un SMS"), fatti)
        schermo.runOnUiThread { cosa = CosaNelFilo.Azione("Quale Anna?", seguiti = listOf(parola("Anna Bruni"), parola("Anna Rossi")), daScegliere = true) }
        schermo.onNodeWithText("Anna Rossi").performClick()
        assertEquals("Anna Rossi", fatti.last())
    }

    @Test
    fun `una risposta che cresce si vede crescere, e finita o interrotta dice com'è andata`() {
        var cosa by mutableStateOf(CosaNelFilo.Risposta("", finita = false))
        mostra { MessaggioDelFilo(cosa) }
        schermo.onNodeWithText("…").assertIsDisplayed()
        schermo.runOnUiThread { cosa = CosaNelFilo.Risposta("Sono 42", finita = false) }
        schermo.onNodeWithText("Sono 42…").assertIsDisplayed()
        schermo.runOnUiThread { cosa = CosaNelFilo.Risposta("Sono 42 euro", finita = true, errore = ErroreModello.CREDITI) }
        schermo.onNodeWithText("Sono 42 euro").assertIsDisplayed()
        schermo.onNodeWithText(ErroreModello.CREDITI.frase).assertIsDisplayed()
    }

    @Test
    fun `sotto un messaggio il sì, il no e il tocco fanno la loro cosa, e la pressione lunga dice perché`() {
        fun fa(cosa: String) = VoceDiMenu(cosa) { fatti += cosa }
        var sotto by mutableStateOf(SottoIlMessaggio("Mando «arrivo» a Persona Inventata?", risposte = listOf(fa("Sì"), fa("No")), voci = listOf(fa("Ferma")), spiegazione = "Non si può annullare"))
        mostra { MessaggioDelFilo(CosaNelFilo.Risposta("Eccolo", finita = true), Modifier.padding(top = 300.dp), menu = menu, sotto = sotto) { fatti += "apre" } }
        for (risposta in listOf("Sì", "No")) schermo.onNodeWithText(risposta).performClick()
        schermo.onNodeWithText("Eccolo").performClick()
        schermo.onNodeWithText("Eccolo").performTouchInput { longClick() }
        schermo.onNodeWithText("Non si può annullare").assertIsDisplayed()
        schermo.onNodeWithText("Informazioni").assertIsDisplayed()
        schermo.onNodeWithText("Ferma").performClick()
        schermo.runOnUiThread { sotto = SottoIlMessaggio("Non ci sono riuscito · Riprova", alTocco = { fatti += "riprova" }) }
        schermo.onNodeWithText("Non ci sono riuscito · Riprova", substring = true).performClick()
        assertEquals(listOf("Sì", "No", "apre", "Ferma", "riprova"), fatti)
    }

    @Test
    fun `un gruppo si apre e si richiude, e dice quante righe non mostra`() {
        mostra { MessaggioDelFilo(CosaNelFilo.Gruppo("4 notifiche", 4, listOf("Posta: due nuove", "Meteo"))) }
        nonCE("Meteo")
        schermo.onNodeWithText("4 notifiche").performClick()
        schermo.onNodeWithText("Meteo").assertIsDisplayed()
        schermo.onNodeWithText("e altre 2").assertIsDisplayed()
        schermo.onNodeWithText("4 notifiche").performClick()
        nonCE("Meteo")
    }

    @Test
    fun `un gruppo che resta sul telefono apre la sua schermata, e non si può chiedere a Filo`() {
        val gruppo = CosaNelFilo.Gruppo("4 notifiche", 4, emptyList(), "2026-12-22", schermata = "notifiche", soloQui = true)
        schermo.runOnUiThread {
            schermo.activity.setContent { AmbienteFilo(bozza, naviga = { nome, argomento -> fatti += "$nome $argomento" }) { MessaggioDelFilo(gruppo, Modifier.padding(top = 300.dp), menu = menu) } }
        }
        schermo.onNodeWithText("4 notifiche").performClick()
        assertEquals(listOf("notifiche 2026-12-22"), fatti)
        schermo.onNodeWithText("4 notifiche").performTouchInput { longClick() }
        schermo.onNodeWithText("Informazioni").assertIsDisplayed()
        nonCE(CHIEDI_A_FILO)
    }

    @Test
    fun `un'icona senza immagine tiene il posto con l'iniziale`() {
        mostra { IconaColNome("bussola", icona = null, menu = menu) { fatti += "aperta" } }
        schermo.onNodeWithText("bussola").performClick()
        assertEquals(listOf("aperta"), fatti)
    }

    @Test
    fun `il menu della barra vuota si apre col dito e dalla lettura dello schermo, e un tocco fa scrivere`() {
        val incolla = Menu(SCRIVI_A_FILO, voci = listOf(VoceDiMenu("Incolla e chiedi") { fatti += "incollata" }))
        mostra { Column(Modifier.padding(top = 300.dp)) { Barra(bozza, {}, menu = incolla) } }
        val campo = schermo.onNode(hasSetTextAction())
        campo.performTouchInput { longClick() }
        schermo.onNodeWithText("Incolla e chiedi").performClick()
        assertEquals(listOf("incollata"), fatti)
        schermo.runOnUiThread { campo.fetchSemanticsNode().config[SemanticsActions.CustomActions].single().action() }
        schermo.onNodeWithText("Incolla e chiedi").performClick()
        campo.performClick()
        campo.assertIsFocused()
    }

    @Test
    fun `l'icona di un'app arriva dal telefono, e quella di un'app che non c'è resta vuota`() {
        var icona by mutableStateOf<Icona>(Icona.App(schermo.activity.packageName))
        var immagine: Painter? = null
        shadowOf(schermo.activity.packageManager).setApplicationIcon(schermo.activity.packageName, ColorDrawable(0xFF3B7DD8.toInt()))
        mostra { immagine = Icone.immagine(icona) }
        schermo.waitUntil(5_000) { immagine != null }
        schermo.runOnUiThread { icona = Icona.App("red.filo.inventata") }
        schermo.waitForIdle()
        assertNull(immagine)
    }
}
