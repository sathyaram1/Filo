package red.filo.app.aree.ascolto

import android.content.Context
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.Configuration
import androidx.work.Worker
import androidx.work.WorkerFactory
import androidx.work.WorkerParameters
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.servizi
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ServiziFinti

/** L'elenco di un giorno sotto il dito, e la voce che accende e spegne. */
@RunWith(AndroidJUnit4::class)
class ElencoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { ServiziFinti(schermo.activity, listOf(Ascolto)) }
    private val registro get() = Ascolto.registro(servizi)
    private val ora = System.currentTimeMillis()

    @Before
    fun prepara() = runBlocking<Unit> {
        // Il segno di vita vero lavora in un altro filo e sopravvive alla prova, che gli chiude l'archivio sotto.
        val fermo = object : WorkerFactory() {
            override fun createWorker(appContext: Context, workerClassName: String, workerParameters: WorkerParameters) =
                object : Worker(appContext, workerParameters) { override fun doWork() = Result.success() }
        }
        WorkManagerTestInitHelper.initializeTestWorkManager(schermo.activity, Configuration.Builder().setExecutor(SynchronousExecutor()).setWorkerFactory(fermo).build())
        servizi.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO
        registro.aggancia(emptyList())
        arriva("Lia Inventata", "Vieni stasera?", "finta.chat", "Chat Finta", persona = true)
        arriva("Lia Inventata", "Porto io il dolce", "finta.chat", "Chat Finta", persona = true)
        arriva("Gol del Calcetto", "3 a 2", "finta.calcetto", "Calcetto Finto")
        val giorno = tutte().first().giorno
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza) { ElencoDelGiorno(servizi, giorno) } } }
        aspetta("Lia Inventata")
    }

    @After
    fun chiudi() = servizi.archivio.close()

    private var chiavi = 0
    private suspend fun arriva(titolo: String, testo: String, pacchetto: String, app: String, persona: Boolean = false) {
        val a = Arrivata("k${chiavi++}", pacchetto, app, mittente = titolo.takeIf { persona }, titolo = titolo, testo = testo, quando = ora + chiavi, suonata = true)
        registro.arriva(null, 5, true) { a }
        registro.finito()
    }

    private fun tutte(): List<RigaNotifica> = runBlocking { servizi.archivio.notifiche().pagina(0, 100) }.filterNot { it.nascosta }
    private fun aspetta(testo: String) = schermo.waitUntil(5_000) { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun sparisce(testo: String) = schermo.waitUntil(5_000) { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isEmpty() }
    private fun menuDi(testo: String) = schermo.onNodeWithText(testo, substring = true).performTouchInput { longClick() }
    private fun voce(testo: String) =
        schermo.onNode(hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle)) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick) and hasText(testo)).performClick()

    @Test
    fun `si etichetta una notifica, si toglie con Annulla, e ciò che arriva intanto non sposta le altre`() = runBlocking<Unit> {
        schermo.onNodeWithText("Porto io il dolce", substring = true).assertDoesNotExist()
        schermo.onNodeWithText("Lia Inventata").performClick()
        aspetta("Porto io il dolce")
        menuDi("Porto io il dolce")
        voce(Giudizio.DOVEVA_SUONARE.parola)
        schermo.waitUntil(5_000) { tutte().any { it.giudizio == Giudizio.DOVEVA_SUONARE && it.testo == "Porto io il dolce" } }
        aspetta(Giudizio.DOVEVA_SUONARE.parola)
        menuDi("Porto io il dolce")
        voce("✓ ${Giudizio.DOVEVA_SUONARE.parola}")
        schermo.waitUntil(5_000) { tutte().none { it.giudizio != null } }

        menuDi("3 a 2")
        val alto = schermo.onNodeWithText("Vieni stasera?", substring = true).fetchSemanticsNode().boundsInRoot
        voce("Togli")
        aspetta("Annulla")
        schermo.waitUntil(5_000) { tutte().size == 2 }
        arriva("Ada Inventata", "Ci sei?", "finta.chat", "Chat Finta", persona = true)
        schermo.waitForIdle()
        assertEquals(alto, schermo.onNodeWithText("Vieni stasera?", substring = true).fetchSemanticsNode().boundsInRoot)
        schermo.onNodeWithText("Annulla").performClick()
        aspetta("3 a 2")
        assertEquals(4, tutte().size)
    }

    @Test
    fun `non registrare più un'app chiede conferma col numero, e senza conferma non succede niente`() {
        menuDi("3 a 2")
        voce("Non registrare più questa app")
        aspetta("Tolgo anche quella già registrata di Calcetto Finto")
        assertEquals("prima della conferma", 3, tutte().size)
        voce("Non registrare più questa app")
        sparisce("3 a 2")
        assertEquals(setOf("finta.chat"), tutte().map { it.pacchetto }.toSet())
        assertEquals(setOf("finta.calcetto"), registro.escluse())
    }

    @Test
    fun `appena dato il permesso registra, anche se Android non lo dice ancora scritto`() = runBlocking<Unit> {
        val veri = schermo.activity.servizi
        assertTrue(veri.permessi.stato(Permesso.NOTIFICHE) != StatoPermesso.DATO)
        Robolectric.setupService(ServizioAscolto::class.java).onListenerConnected()
        Ascolto.registro(veri).finito()
        assertTrue(Ascolto.registro(veri).agganciato)
        assertEquals("Acceso", Ascolto.vociDiPagina(veri).first().valore.first())
    }

    @Test
    fun `la riga del giorno apre l'elenco, e la voce della pagina di Filo spegne e riaccende`() = runBlocking<Unit> {
        val gruppo = servizi.filo.flusso().first().single().cosa as red.filo.app.comune.contratti.CosaNelFilo.Gruppo
        assertTrue("il testo non va al modello né si condivide", gruppo.soloQui && gruppo.righe.isEmpty())
        assertEquals(tutte().first().giorno, gruppo.riferimento)
        assertTrue(servizi.aree.schermate.any { it.nome == gruppo.schermata })
        val voce = Ascolto.vociDiPagina(servizi).first()
        assertEquals("Acceso", voce.valore.first())
        voce.alTocco()
        assertEquals("Spento", voce.valore.first())
        arriva("Lia Inventata", "Non mi vedi", "finta.chat", "Chat Finta", persona = true)
        assertEquals("spento non registra", 3, tutte().size)
        voce.alTocco()
        assertEquals("Acceso", voce.valore.first())
    }
}
