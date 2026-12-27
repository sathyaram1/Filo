package red.filo.app.aree.casa

import android.content.Context
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.bozzaRicordata
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.servizi

/**
 * Verde: il comportamento c'è, manca chi lo difende. Si copia in
 * `android/app/src/test/kotlin/red/filo/app/aree/casa/Giro1BozzaTest.kt`, poi `npm run android:test -- --tests '*Giro1*'`.
 */
@RunWith(AndroidJUnit4::class)
class Giro1BozzaTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun `r6 uscire da Filo mette da parte la frase a metà, e dopo un riavvio c'è ancora`() {
        val contesto = ApplicationProvider.getApplicationContext<Context>()
        val bozza = contesto.servizi.bozza
        bozza.allega(Allegato.Link("https://esempio.it"))
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput("ricordami di chiamare la")
        schermo.waitForIdle()
        schermo.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        schermo.waitUntil(5_000) { bozza.lasciate.value.isNotEmpty() }
        // Il file si scrive in sottofondo: si rilegge finché c'è, come farebbe Filo riaperto.
        schermo.waitUntil(5_000) { bozzaRicordata(contesto, CoroutineScope(Dispatchers.Default)).lasciate.value.isNotEmpty() }
        val riletta = bozzaRicordata(contesto, CoroutineScope(Dispatchers.Default))
        assertEquals("", riletta.contenuto.value.testo)
        val frase = riletta.lasciate.value.single().contenuto
        assertEquals("ricordami di chiamare la", frase.testo)
        assertEquals(listOf(Allegato.Link("https://esempio.it")), frase.allegati)
    }
}
