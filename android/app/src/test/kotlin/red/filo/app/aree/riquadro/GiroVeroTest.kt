package red.filo.app.aree.riquadro

import android.Manifest
import android.content.Context
import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.TimeZone
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.FiloApp
import red.filo.app.aree.azioni.Azioni
import red.filo.app.aree.browser.Browser
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.chiedi.AreaChiedi
import red.filo.app.aree.chiedi.Attrezzi
import red.filo.app.aree.chiedi.attrezziVeri
import red.filo.app.aree.chiedi.domandeAFilo
import red.filo.app.aree.diventarecasa.DiventareCasa
import red.filo.app.aree.filo.IlFilo
import red.filo.app.aree.impegni.CalendarioDiProva
import red.filo.app.aree.impegni.Impegni
import red.filo.app.aree.ricerca.Ricerca
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.StatoDelPosto
import red.filo.app.comune.ferma
import red.filo.app.finti.AccessoFinto

private const val ORA = 3_600_000L

class TuttaLApp : FiloApp() {
    override val elenco: List<Area> = listOf(
        // La sveglia vera chiede ad Android un lavoro in sottofondo, che qui non c'è.
        Casa, DiventareCasa, Ricerca, IlFilo, AreaChiedi { s -> attrezziVeri(s).run { Attrezzi(anthropic, openRouter, cifra, tornaLaRete, {}, avvisi, davanti, telefono) } }, Azioni, Impegni, Browser, Riquadro,
        object : Area {
            override val nome = "ingresso"
            val posto = AccessoFinto(StatoDelPosto.Dentro(leggera = false, riparte = System.currentTimeMillis() + 90 * ORA), System.getenv("OPENROUTER_API_KEY"))
            override fun accesso(servizi: Servizi) = posto
        },
    )

    override fun attachBaseContext(base: Context) {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val adesso = System.currentTimeMillis()
        val inizio = adesso - adesso % ORA
        val ore = JSONObject().put("ore", JSONArray(List(60) { JSONArray(listOf(inizio + it * ORA, 5.0 + it % 7, if (it == 6) "lightrain" else "partlycloudy_day")) }))
        base.getSharedPreferences("riquadro", Context.MODE_PRIVATE).edit().apply {
            for (c in listOf("41.9 12.5", "45.5 9.2")) putString("meteo $c", JSONObject().put("corpo", ore).put("quando", adesso - 60_000).put("scade", adesso + ORA).toString())
        }.commit()
        super.attachBaseContext(base)
    }
}

@RunWith(AndroidJUnit4::class)
@Config(application = TuttaLApp::class, qualifiers = "w411dp-h891dp-mdpi")
class GiroVeroTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()
    private val app get() = schermo.activity.application as FiloApp
    private val resoconto = StringBuilder()
    private val barra get() = schermo.onNode(hasSetTextAction())

    private fun scrivi(s: String) { resoconto.appendLine(s); File(System.getenv("GIRO_VERO")!!).writeText(resoconto.toString()) }

    private fun dump(titolo: String) {
        schermo.waitForIdle()
        scrivi("\n## $titolo  [pila ${app.servizi.navigazione.pila.value.map { it.schermata }}]")
        val nodi = schermo.onAllNodes(androidx.compose.ui.test.SemanticsMatcher("testo") { it.config.getOrNull(SemanticsProperties.Text) != null || it.config.getOrNull(SemanticsProperties.EditableText) != null || it.config.getOrNull(SemanticsProperties.ContentDescription) != null }).fetchSemanticsNodes(false)
        nodi.filter { it.layoutInfo.isPlaced }.forEach { n ->
            val b = n.boundsInRoot
            scrivi("  ${b.left.toInt()},${b.top.toInt()} ${b.width.toInt()}x${b.height.toInt()} ${n.config.getOrNull(SemanticsProperties.Text)?.joinToString(" | ") { it.text } ?: n.config.getOrNull(SemanticsProperties.EditableText)?.let { "[campo] $it" } ?: ("(" + n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString() + ")")}${if (n.config.getOrNull(SemanticsActions.OnClick) != null) " <tocco>" else ""}${if (n.config.getOrNull(SemanticsActions.OnLongClick) != null) " <lunga>" else ""}")
        }
    }

    private fun cE(t: String) = schermo.onAllNodesWithText(t, substring = true).fetchSemanticsNodes(false).any { it.layoutInfo.isPlaced }
    private fun tocca(t: String) { schermo.waitUntil("tocco $t", 10_000) { cE(t) }; schermo.onAllNodesWithText(t, substring = true).onFirst().performClick(); schermo.waitForIdle() }
    private fun lunga(t: String) { schermo.onAllNodesWithText(t, substring = true).onFirst().performTouchInput { longClick() }; schermo.waitForIdle() }

    private fun manda(frase: String) {
        barra.performTextInput(frase)
        schermo.waitForIdle()
        Thread.sleep(500)
        val da = System.nanoTime()
        schermo.onNodeWithContentDescription("Invia").performClick()
        scrivi("\n>>> $frase")
        // Finché la prima risposta è arrivata tutta.
        val vive = app.servizi.domandeAFilo.motore.vive
        runCatching { schermo.waitUntil(5_000) { Thread.sleep(5); vive.value.isNotEmpty() } }.onFailure { scrivi("    non l'ho vista partire") }
        runCatching { schermo.waitUntil(60_000) { Thread.sleep(20); vive.value.isEmpty() } }.onFailure { scrivi("    non finisce: ${vive.value}") }
        Thread.sleep(700)
        schermo.waitForIdle()
        scrivi("    ${(System.nanoTime() - da) / 1_000_000} ms")
    }

    private fun cambia(frase: String) {
        barra.performTextInput(frase)
        schermo.onNodeWithContentDescription("Invia").performClick()
        scrivi("\n>>> (anteprima) $frase")
        dump("subito dopo")
        runCatching { schermo.waitUntil(60_000) { Thread.sleep(50); !cE("Lo cambio") && !cE("Lo preparo") } }
    }
    private fun casa() { schermo.runOnUiThread { app.servizi.navigazione.allaBase() }; schermo.waitForIdle() }

    @Test
    fun `solo le impossibili`() {
        assumeTrue(System.getenv("GIRO_VERO") != null)
        shadowOf(app).grantPermissions(Manifest.permission.READ_CALENDAR)
        for (f in listOf("mettimi in casa quanti passi ho fatto oggi", "metti in casa l'ultima mail che mi è arrivata", "tieni in casa il prezzo dell'oro")) {
            casa(); manda(f)
            scrivi("    mancanti: ${app.servizi.impostazioni.leggi(Riquadro.MANCANTI)}")
            dump("dopo")
        }
    }

    @After fun chiudi() { if (System.getenv("GIRO_VERO") != null) app.ferma() }

    @Test
    fun `altre richieste`() {
        assumeTrue(System.getenv("GIRO_VERO") != null)
        shadowOf(app).grantPermissions(Manifest.permission.READ_CALENDAR)
        val lista = """{"nome":"Valigia","righe":[[{"parte":"passi","passi":[{"testo":"Passaporto","fatto":true},{"testo":"Caricatore"},{"testo":"Costume"}]}]]}"""
        val ora = """{"nome":"Ora","righe":[[{"parte":"ora","misura":"enorme"}]]}"""
        val casi = listOf(
            "fammi un riquadro con ora, data, meteo di Milano, batteria, prossimi 3 impegni, bitcoin, ethereum e la lista della spesa: pane, latte, uova" to null,
            "la lista della spesa: pane, latte, uova, burro, farina, sale, zucchero, caffè, tè, olio, aceto, pasta" to null,
            ("scrivi in casa questo: " + "Ricordati che domani mattina prima di uscire devi passare in farmacia a prendere le medicine della nonna, poi portarle da lei entro le undici, fermarti al mercato per la frutta, chiamare l'idraulico per la perdita in bagno e confermare la cena di sabato con Marta e Paolo.") to null,
            "mettimi la mia foto preferita" to null,
            "le ultime notifiche di whatsapp" to null,
            "un orologio analogico" to null,
            "il prezzo dell'oro" to null,
            "conto alla rovescia per Natale" to null,
            "quanto manca a stasera alle 20" to null,
            "il meteo dove sono" to null,
            "metimi meto e orra" to null,
            "show me the weather in London and the time there" to null,
            "la mail più recente" to null,
            "aggiungi spazzolino e togli costume" to lista,
            "spunta il caricatore" to lista,
            "fallo rosso" to ora,
            "più grande" to ora,
            "spostalo sotto la riga" to ora,
            "aggiungi le previsioni di dopodomani a Napoli" to ora,
            "il secondo tempo della partita e l'ora" to null,
        )
        File(System.getenv("GIRO_VERO")!! + ".richieste").writeText(casi.joinToString("\n") { (frase, attuale) ->
            val da = System.nanoTime()
            val esito = runCatching { runBlocking { Componi(app.servizi, System::currentTimeMillis).componi(frase, attuale?.let(::leggiDescrizione)) } }
            "* $frase${if (attuale != null) " (cambia)" else ""} [${(System.nanoTime() - da) / 1_000_000} ms]\n    ${esito.fold({ "${it.descrizione?.inJson()}\n    manca ${it.manca}\n    nota ${it.nota}" }, { "RIFIUTO $it" })}"
        })
    }

    @Test
    fun `il giro intero col modello vero`() {
        assumeTrue(System.getenv("GIRO_VERO") != null)
        val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()
        val adesso = System.currentTimeMillis()
        calendario.eventi += mapOf(Instances.EVENT_ID to 7L, Instances.TITLE to "Dentista <script>alert(1)</script>", Instances.BEGIN to adesso + 5 * ORA, Instances.END to adesso + 6 * ORA, Instances.EVENT_LOCATION to "via Roma 44", Instances.ALL_DAY to 0)
        calendario.eventi += mapOf(Instances.EVENT_ID to 8L, Instances.TITLE to "Cena da Marta", Instances.BEGIN to adesso + 30 * ORA, Instances.END to adesso + 32 * ORA, Instances.ALL_DAY to 0)
        if (System.getenv("SENZA_CALENDARIO") == null) shadowOf(app).grantPermissions(Manifest.permission.READ_CALENDAR)
        dump("casa all'inizio")
        try {
            manda("mettimi il prossimo impegno in casa")
            dump("dopo la prima richiesta")
            tocca("Mettilo in casa")
            Thread.sleep(300)
            dump("in casa")
            tocca("Dentista")
            scrivi("intento: ${shadowOf(app).nextStartedActivity}")
            casa()
            lunga("Dentista")
            dump("pressione lunga")
            tocca("Cambia")
            dump("cambia")
            cambia("aggiungi sopra l'ora grande coi secondi")
            dump("cambiato")
            cambia("togli i secondi e mettila al centro")
            dump("cambiato ancora")
            tocca("Mettilo in casa")
            dump("in casa cambiato")
            manda("togli il riquadro")
            dump("tolto")
            casa()
            dump("casa senza")
            schermo.runOnUiThread { app.servizi.navigazione.apri(red.filo.app.comune.Navigazione.FILO) }
            schermo.waitForIdle()
            tocca("Tolto dalla casa")
            Thread.sleep(300)
            dump("riga aperta")
            tocca("Rimetti")
            Thread.sleep(300)
            dump("rimesso, nel filo")
            casa()
            dump("rimesso, in casa")
            for (f in listOf("mettimi in casa quanti passi ho fatto oggi", "ora grande e meteo", "vorrei vedere in casa le previsioni di Milano di oggi e i titoli del giornale")) {
                casa()
                manda(f)
                dump("dopo «$f»")
                if (cE("Mettilo in casa")) { tocca("Mettilo in casa"); Thread.sleep(300); dump("in casa") }
            }
            schermo.runOnUiThread { app.servizi.navigazione.apri(red.filo.app.comune.Navigazione.PAGINA_DI_FILO) }
            dump("pagina di Filo")
        } catch (e: Throwable) {
            scrivi("ROTTO: $e")
            dump("dove si è rotto")
            throw e
        }
    }
}
