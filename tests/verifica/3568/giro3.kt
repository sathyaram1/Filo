package red.filo.app.aree.filo

import android.os.Looper
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Domande
import red.filo.app.comune.contratti.Evento

private object ChiRispondeNelGiro3 : Area {
    override val nome = "chi_risponde"
    override fun domande(servizi: Servizi) = object : Domande {
        override suspend fun manda(contenuto: Bozza.Contenuto) { servizi.filo.aggiungi(CosaNelFilo.Domanda(contenuto.testo, contenuto.allegati)) }
    }
}

class DiVerificaGiro3 : FiloApp() {
    override val elenco = listOf(Casa, Ricerca, IlFilo, ChiRispondeNelGiro3)
}

/** Casa, ricerca e filo veri insieme: i punti in cui il riallineamento li ha incrociati. */
@RunWith(AndroidJUnit4::class)
@Config(application = DiVerificaGiro3::class, qualifiers = "w411dp-h891dp-mdpi")
class VerificaGiro3 {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val servizi by lazy { (schermo.activity.application as FiloApp).servizi }
    private val aperto get() = servizi.navigazione.pila.value.last().schermata == Navigazione.FILO
    private fun siVede(testo: String) = schermo.onAllNodes(hasText(testo, substring = true)).fetchSemanticsNodes().any { it.layoutInfo.isPlaced && it.boundsInRoot.height > 0 }
    private fun aspetta(cosa: String, vero: () -> Boolean) = schermo.waitUntil(cosa, 10_000) { shadowOf(Looper.getMainLooper()).idle(); vero() }
    private fun assesta() = repeat(20) { Thread.sleep(50); shadowOf(Looper.getMainLooper()).idle(); schermo.waitForIdle() }

    private fun riempi(quanti: Int) = runBlocking {
        for (i in 1..quanti) servizi.filo.rimetti(Evento(i.toLong(), System.currentTimeMillis() - (quanti - i) * 900_000L, CosaNelFilo.Nota("voce $i, una nota")))
    }

    private fun apri(evento: Long?, siLegge: String) {
        schermo.runOnUiThread { servizi.navigazione.apri(Navigazione.FILO, evento?.toString()) }
        aspetta(siLegge) { siVede(siLegge) }
        schermo.waitForIdle()
    }

    private fun scrivi(testo: String) {
        schermo.onNode(hasSetTextAction()).performClick()
        schermo.onNode(hasSetTextAction()).performTextInput(testo)
    }

    /** Il dito lento non dà spinta: conta solo la strada. */
    private fun passata(da: Float, di: Float, lenta: Boolean) = schermo.onRoot().performTouchInput {
        down(Offset(centerX, da))
        repeat(10) { moveBy(Offset(0f, di / 10), if (lenta) 60 else 16) }
        if (lenta) repeat(3) { advanceEventTime(100); moveBy(Offset.Zero) }
        up()
    }

    private fun inFondo() = schermo.onNode(hasScrollToIndexAction()).fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].let { it.value() >= it.maxValue() }

    @Test
    fun `r1 leggendo una risposta lunga fino alla fine il filo resta aperto`() {
        riempi(60)
        runBlocking {
            servizi.filo.aggiungi(CosaNelFilo.Domanda("come si fa il pane?"))
            servizi.filo.aggiungi(CosaNelFilo.Risposta((1..60).joinToString("\n") { "- passo $it" }, finita = true))
        }
        val chiusi = mutableListOf<String>()
        for (lunga in listOf(120f, 300f, 450f, 600f)) for (lenta in listOf(false, true)) {
            apri(null, "come si fa il pane?")
            var passate = 0
            while (passate < 40 && aperto && !inFondo()) { passata(740f, -lunga, lenta); schermo.waitForIdle(); passate++ }
            if (!aperto) chiusi += "passate di $lunga ${if (lenta) "lente" else "svelte"}"
            schermo.runOnUiThread { servizi.navigazione.allaBase() }
            schermo.waitForIdle()
        }
        assertEquals("il filo si è chiuso arrivando in fondo", emptyList<String>(), chiusi)
    }

    @Test
    fun `r1 tornando col dito alle ultime cose il filo resta aperto`() {
        riempi(60)
        val chiusi = mutableListOf<String>()
        for (da in listOf(44L, 46L)) for (lunga in listOf(200f, 400f, 550f)) {
            apri(da, "voce $da,")
            passata(750f, -lunga, lenta = false)
            schermo.waitForIdle()
            if (!aperto) chiusi += "da $da, passata di $lunga"
            schermo.runOnUiThread { servizi.navigazione.allaBase() }
            schermo.waitForIdle()
        }
        assertEquals("il filo si è chiuso arrivando in fondo", emptyList<String>(), chiusi)
    }

    @Test
    fun `r2 una domanda mandata dopo essere saliti nel passato si vede`() {
        riempi(100)
        apri(null, "voce 100,")
        repeat(3) { passata(150f, 500f, lenta = false); schermo.waitForIdle() }
        assertTrue("si legge il passato", aperto && !siVede("voce 100,"))
        scrivi("quanto dista la luna")
        aspetta("Chiedi a Filo") { siVede("Chiedi a Filo") }
        schermo.onNodeWithText("Chiedi a Filo").performClick()
        assesta()
        assertTrue("la domanda appena mandata non si vede", siVede("quanto dista la luna"))
    }

    @Test
    fun `r2 una risposta finita mentre si scriveva nella barra si annuncia`() {
        riempi(100)
        val risposta = runBlocking { servizi.filo.aggiungi(CosaNelFilo.Risposta("comincio", finita = false)) }.id
        apri(20, "voce 20,")
        scrivi("quan")
        schermo.waitForIdle()
        runBlocking { servizi.filo.aggiorna(risposta, CosaNelFilo.Risposta("ho finito", finita = true)) }
        assesta()
        schermo.runOnUiThread { servizi.bozza.scrivi("") }
        assesta()
        assertTrue("niente dice che è arrivata", siVede("È arrivata una risposta"))
    }
}
