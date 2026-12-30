package red.filo.app.aree.edizioni

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Segnalazioni.Perche
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.servizi

/** Ciò che dipende da Android: la dichiarazione davanti alla sua domanda, e la cifratura del telefono vero. */
@RunWith(AndroidJUnit4::class)
class EdizioniSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun primaDellaRubricaFiloDiceCosaLeggeEConNonOraAndroidNonChiede() {
        val permessi = schermo.activity.servizi.permessi
        assumeTrue("un'altra prova l'ha già dato", permessi.stato(Permesso.PERSONE) != StatoPermesso.DATO)
        runBlocking {
            val esito = async(Dispatchers.Default) { permessi.chiedi(Permesso.PERSONE) }
            schermo.waitUntil("la dichiarazione", 10_000) { schermo.onAllNodes(hasText("Filo legge la tua rubrica")).fetchSemanticsNodes().isNotEmpty() }
            takeScreenshot().writeToTestStorage("prima-della-rubrica")
            schermo.onNodeWithText("Non ora").performClick()
            assertNotEquals(StatoPermesso.DATO, esito.await())
            assertTrue("davanti c'è ancora Filo, non la domanda di Android", schermo.activity.hasWindowFocus())
        }
    }

    @Test
    fun senzaReteUnaSegnalazioneRestaScrittaGiàCifrata() = runBlocking {
        val cartella = File(schermo.activity.cacheDir, "segnalazioni-di-prova").apply { deleteRecursively() }
        val nessuno = OkHttpClient.Builder().addInterceptor { throw IOException("senza rete") }.build()
        val coda = Coda(cartella, Posta(http = nessuno), Lucchetto(), "prova", {}) {}
        try {
            coda.segnala("Una risposta di prova", "Una domanda di prova", Perche.ALTRO)
            assertEquals("resta da mandare", false, coda.lavora())
            val scritta = coda.aspettano().single().readText()
            assertTrue(JSONObject(scritta).getJSONObject("text").getString("stringValue").startsWith("FENC1:"))
            assertTrue("di prova" !in scritta)
        } finally {
            cartella.deleteRecursively()
        }
    }
}
