package red.filo.app.aree.perte

// Si copia in android/app/src/test/kotlin/red/filo/app/aree/perte/VerificaGiro2.kt e si lancia con
// npm run android:test -- --tests '*VerificaGiro2*'. Fuori da android/ perché è rossa finché il rilievo resta.

import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.ascolto.Ascolto
import red.filo.app.aree.azioni.installa
import red.filo.app.aree.filtro.Filtro
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti

/** Persone e app sono inventate. */
@RunWith(AndroidJUnit4::class)
class VerificaGiro2 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { ServiziFinti(schermo.activity, listOf(Ascolto, Filtro, PerTe), modello = ModelloFinto.cheRisponde("{}")).also { it.permessi.stati[Permesso.NOTIFICHE] = StatoPermesso.DATO; it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO } }
    private val motore by lazy { Motore(servizi, Tempi(quiete = 0, limite = 0, conferma = 300, confermaTardi = 60_000)) }
    private var ora = System.currentTimeMillis() - 60_000

    @Before
    fun prepara() {
        schermo.activity.getSharedPreferences("perte", 0).edit().clear().commit()
        schermo.activity.application.installa("Chat Finta", "finta.chat")
        PerTe.con(servizi, motore)
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        Ascolto.registro(servizi).aggancia(emptyList())
        Filtro.avvia(servizi)
        motore.avvia()
        finche("il conto comincia") { motore.segni.value.inizio != null }
    }

    @After
    fun chiudi() = servizi.chiudi()

    private fun finche(cosa: String, vero: () -> Boolean) = runCatching { schermo.waitUntil(8_000) { vero() } }.getOrElse { throw AssertionError("mai successo: $cosa", it) }
    private fun siLegge(testo: String) = finche("si legge «$testo»") { schermo.onAllNodesWithText(testo, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun daParte(testo: String) = runBlocking {
        ora += 1_000
        servizi.archivio.notifiche().aggiungi(RigaNotifica(0, "bocce", "finta.chat", "Messaggi", "Bocciofila", "Ugo Finto", null, testo, false, ora, app = "Chat Finta", esito = Esito.DA_PARTE, aspetta = false, giorno = java.time.LocalDate.now().toString()))
    }
    private fun apri() {
        schermo.runOnUiThread { schermo.activity.setContent { AmbienteFilo(servizi.bozza) { ElencoPerTe(servizi, null) } } }
        siLegge("Bocciofila,")
        schermo.onNodeWithText("Bocciofila,", substring = true).performClick()
        siLegge("Apri Chat Finta")
    }
    private fun chiudiElenco() { schermo.runOnUiThread { schermo.activity.setContent { } }; schermo.waitForIdle() }

    @Test
    fun `r1 una risposta lasciata a metà sotto un messaggio da parte si ritrova anche dopo un'altra notifica da parte`() {
        daParte("Domenica porti tu le bocce?")
        finche("è da parte") { motore.quadro.value?.daParte?.size == 1 }
        apri()
        schermo.onNodeWithText("Domenica porti tu", substring = true).performTouchInput { longClick() }
        schermo.waitForIdle()
        schermo.onNode(hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle)) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick) and hasText("Rispondi")).performClick()
        val campo = hasSetTextAction() and hasContentDescription("Scrivi a Bocciofila")
        finche("il campo") { schermo.onAllNodes(campo).fetchSemanticsNodes().size == 1 }
        schermo.onNode(campo).performTextReplacement("Le porto io, e anche")
        finche("si salva") { runBlocking { servizi.archivio.risposte().da(0).first() }.any { it.testo == "Le porto io, e anche" } }
        chiudiElenco()

        apri()
        siLegge("Le porto io, e anche")
        chiudiElenco()

        daParte("Ahah")
        finche("la nuova è contata") { motore.quadro.value?.daParte?.size == 1 }
        apri()
        siLegge("Le porto io, e anche")
    }
}
