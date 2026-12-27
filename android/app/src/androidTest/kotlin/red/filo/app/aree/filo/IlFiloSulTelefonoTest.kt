package red.filo.app.aree.filo

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.printToString
import androidx.compose.ui.test.swipeDown
import androidx.room.Room
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.system.measureTimeMillis
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.FiloNellArchivio
import red.filo.app.comune.archivio.comeSempre
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.servizi
import red.filo.app.comune.versoIlFilo

/** Ciò che le prove sul computer imitano: il dito e «indietro» di Android, la notifica che apre Filo, l'indice del telefono. */
@RunWith(AndroidJUnit4::class)
class IlFiloSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private fun aspetta(testo: String) = schermo.waitUntil("si vede «$testo»", 10_000) { schermo.onAllNodes(hasText(testo)).fetchSemanticsNodes().isNotEmpty() }

    private fun comeSta() = schermo.activity.servizi.run { "pila ${navigazione.pila.value}, barra ${bozza.contenuto.value}, tolti ${bozza.tolti.value}, stati ${bozza.stati.value}, finestra ${schermo.activity.lifecycle.currentState} ${schermo.activity.hasWindowFocus()}" }

    @Test
    fun diagnosiDallaBase() = prova { schermo.activity.servizi.navigazione.allaBase(); schermo.waitForIdle() }

    @Test
    fun ilDitoInGiùApreIlFiloIndietroLoChiudeELaNotificaCiRiporta() = prova {}

    private fun prova(prima: () -> Unit) {
        val servizi = schermo.activity.servizi
        val com = comeSta()
        prima()
        val nota = runBlocking { servizi.filo.aggiungi(CosaNelFilo.Nota("Una nota di prova")) }
        try {
            schermo.onRoot().performTouchInput { swipeDown(startY = height * 0.3f, endY = height * 0.8f) }
            runCatching { aspetta("Una nota di prova") }.onFailure {
                throw AssertionError("DIAGNOSI prima: $com. Dopo: ${comeSta()}. ${schermo.onRoot().printToString().replace("\n", " | ")}")
            }
            schermo.onNodeWithText("Una nota di prova").assertIsDisplayed()
            takeScreenshot().writeToTestStorage("filo")
            schermo.runOnUiThread { schermo.activity.onBackPressedDispatcher.onBackPressed() }
            schermo.waitUntil(10_000) { schermo.onAllNodes(hasText("Una nota di prova")).fetchSemanticsNodes().isEmpty() }
            versoIlFilo(schermo.activity, nota.id).send()
            aspetta("Una nota di prova")
        } finally {
            runBlocking { servizi.filo.togli(nota.id) }
        }
    }

    @Test
    fun ventimilaEventiSiApronoESiCercanoInFretta() = runBlocking {
        val archivio = Room.inMemoryDatabaseBuilder(schermo.activity, Archivio::class.java).comeSempre().build()
        try {
            val filo = FiloNellArchivio(archivio.eventi(), { emptyList() })
            archivio.useWriterConnection { c ->
                c.immediateTransaction { for (i in 1L..20_000L) filo.rimetti(Evento(i, i, CosaNelFilo.Nota(if (i == 400L) "il preventivo della caldaia" else "voce $i, una nota"))) }
            }
            filo.intorno(null, PASSO, 0).first()
            val aperto = measureTimeMillis { assertEquals(PASSO, filo.intorno(null, PASSO, 0).first().eventi.size) }
            val cercata = measureTimeMillis { assertEquals(listOf(400L), filo.cerca("caldaia").map { it.id }) }
            val lontano = measureTimeMillis { assertEquals(PASSO * 2, filo.intorno(400, PASSO, PASSO).first().eventi.size) }
            assertTrue("aperto in $aperto ms, cercato in $cercata, lontano in $lontano", aperto < 300 && cercata < 100 && lontano < 300)
        } finally {
            archivio.close()
        }
    }
}
