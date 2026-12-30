package red.filo.app.aree.riflessione

import androidx.activity.compose.setContent
import androidx.compose.runtime.key
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.PER_IL_PLAY_STORE
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaNotte
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca
import red.filo.app.finti.ServiziFinti

/** L'elenco di una notte sotto il dito, e gli interruttori della pagina di Filo. */
@RunWith(AndroidJUnit4::class)
class CoseImparateTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { ServiziFinti(schermo.activity, listOf(Riflessione)).also { it.impostazioni.scrivi(ACCESA, true) } }
    private val giorno = "2026-03-11"

    @Before
    fun prepara() = runBlocking {
        val app = listOf("Voltaria", "Turnario")
        servizi.ricerca.scrivi("app", app.map { VoceDiRicerca("app", it, TipoDiVoce.APP, it, apri = Apertura.App("finta.$it", it)) })
        app.zip(listOf("bolletta", "turni")).forEach { (nome, parola) -> servizi.ricerca.impara("app", nome, Parola(parola, Origine.MODELLO)) }
        servizi.archivio.riflessione().run {
            scrivi(RigaNotte(giorno, 0, ricerche = 2))
            scrivi(listOf(RigaImparata("ricerche", "app", "Voltaria", "bolletta", "Voltaria", giorno, 1, 2, cercata = "bolletta"), RigaImparata("ricerche", "app", "Turnario", "turni", "Turnario", giorno, 2, 2, cercata = "turni")))
        }
    }

    @After
    fun chiudi() = servizi.chiudi()

    private fun imparate() = runBlocking { servizi.ricerca.leggi() }.mapNotNull { it.parole.find { p -> p.origine == Origine.MODELLO }?.testo }.toSet()
    private fun posto(testo: String) = schermo.onNodeWithText(testo, substring = true).fetchSemanticsNode().boundsInRoot
    private fun aspetta(testo: String) = schermo.waitUntil(5_000) { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty() }

    @Test
    fun `annullarne una la toglie alla ricerca senza spostare le righe, e nello stesso punto si rimette`() {
        for (quale in listOf(giorno, null)) {
            schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza) { key(quale) { CoseImparate(servizi, quale) } } } }
            aspetta(if (quale == null) "Cose imparate di notte" else "ho imparato")
            aspetta("turni")
            val prima = posto("«bolletta»") to posto("«turni»")
            schermo.onAllNodesWithText("Annulla").onFirst().performClick()
            aspetta("Rimetti")
            schermo.waitUntil(5_000) { imparate().size == 1 }
            assertEquals(prima, posto("«bolletta»") to posto("«turni»"))
            schermo.onNodeWithText("Rimetti").performClick()
            schermo.waitUntil("rimessa, $quale", 5_000) { imparate() == setOf("bolletta", "turni") }
            schermo.waitUntil(5_000) { schermo.onAllNodesWithText("Rimetti").fetchSemanticsNodes().isEmpty() }
        }
    }

    @Test
    fun `nella pagina di Filo il generale spegne tutto, e toccare un argomento spento lo riaccende davvero`() = runBlocking {
        val voci = Riflessione.vociDiPagina(servizi)
        val (generale, parole) = voci.first() to voci.single { it.testo == "Parole con cui cerchi" }
        suspend fun stato() = listOf(generale, parole).map { it.valore.first()!!.substringBefore(" ·") }
        assertEquals(listOf("Acceso", "Acceso"), stato())
        generale.alTocco()
        assertEquals(listOf("Spento", "Spento"), stato())
        parole.alTocco()
        assertEquals(listOf("Acceso", "Acceso"), stato())
        parole.alTocco()
        assertEquals(listOf("Acceso", "Spento"), stato())
    }

    /** Lo promettono l'informativa e le risposte per Google: senza un sì, di notte non esce niente. */
    @Test
    fun `nel Play Store parte spento, e si accende solo dopo Accetto`() = runBlocking {
        servizi.impostazioni.azzera(ACCESA)
        fun accesa() = servizi.impostazioni.leggi(ACCESA)
        assertEquals(!PER_IL_PLAY_STORE, accesa())
        servizi.impostazioni.scrivi(ACCESA, false)
        val generale = Riflessione.vociDiPagina(servizi).first()
        val aParole = servizi.aree.azioni.single { it.nome == IMPARA_DI_NOTTE }
        val strade = listOf<suspend () -> Unit>({ generale.alTocco() }, { aParole.esegui(JSONObject().put("acceso", true)) })
        for (strada in strade) {
            servizi.permessi.diceAccetto = false
            strada()
            assertFalse("«Non ora» la lascia spenta", accesa())
            servizi.permessi.diceAccetto = true
            strada()
            assertTrue(accesa())
            servizi.impostazioni.scrivi(ACCESA, false)
        }
    }
}
