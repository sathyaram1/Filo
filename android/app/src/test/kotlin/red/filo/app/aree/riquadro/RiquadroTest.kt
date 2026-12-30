package red.filo.app.aree.riquadro

import android.content.Context
import android.content.Intent
import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.TimeZone
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.aree.casa.Casa
import red.filo.app.aree.casa.SenzaAree
import red.filo.app.aree.impegni.CalendarioDiProva
import red.filo.app.comune.Area
import red.filo.app.comune.Navigazione
import red.filo.app.comune.Schermata
import red.filo.app.comune.Servizi
import red.filo.app.comune.componenti.AmbienteFilo
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.esegui
import red.filo.app.comune.segui
import red.filo.app.finti.AppFinte
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.appFinta

private const val DENTISTA = "Dentista <script>alert(1)</script>"

/** Il riquadro nella casa vera: chiesto, guardato, messo, spostato, cambiato e tolto. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class, qualifiers = "w411dp-h891dp-mdpi")
class RiquadroTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    private val fuso = TimeZone.getDefault()
    private val app = listOf("Telefono", "Messaggi", "Fotocamera", "Internet").map { appFinta(it) }
    private val modello = ModelloFinto(emptyList())
    private lateinit var servizi: ServiziFinti
    private lateinit var riquadri: Riquadri
    private var ora = 0L

    private val conFilo = object : Area {
        override val nome = "finta"
        override fun schermate(servizi: Servizi) = listOf(Schermata(Navigazione.FILO) { BasicText("Il filo di prova", Modifier.fillMaxSize()) })
    }

    @Before
    fun apri() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        ora = il("2026-12-30T10:20")
        val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()
        calendario.eventi += mapOf(Instances.EVENT_ID to 7L, Instances.TITLE to DENTISTA, Instances.BEGIN to il("2026-12-30T16:30"), Instances.END to il("2026-12-30T17:00"), Instances.EVENT_LOCATION to "via Roma 44", Instances.ALL_DAY to 0)
        servizi = ServiziFinti(schermo.activity.application, listOf(Casa, Riquadro, conFilo), modello = modello, app = AppFinte(app, app.map { it.pacchetto }))
        servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
        riquadri = Riquadro.di(servizi, { ora }) { Fonti(schermo.activity.getSharedPreferences("riquadro-di-prova", Context.MODE_PRIVATE), { ora }) }
    }

    @After
    fun chiudi() {
        servizi.ambito.cancel()
        TimeZone.setDefault(fuso)
    }

    private fun il(testo: String) = LocalDateTime.parse(testo).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    private fun aspetta(testo: String) = schermo.waitUntil(testo, 5_000) { schermo.onNodeWithText(testo).isDisplayed() }
    private fun nonSiVede(testo: String) = schermo.waitUntil("$testo non si vede più", 5_000) { !schermo.onNodeWithText(testo).isDisplayed() }
    private fun tocca(testo: String) { aspetta(testo); schermo.onNodeWithText(testo).performClick() }
    private fun premiALungo(testo: String) { aspetta(testo); schermo.onNodeWithText(testo).performTouchInput { longClick() } }
    private fun dove(testo: String) = schermo.onNodeWithText(testo).fetchSemanticsNode().boundsInRoot
    private val barra get() = schermo.onNode(hasSetTextAction())
    private val filo get() = (servizi.filo as FiloFinto).eventi
    private fun risponde(json: String) { modello.pezzi = listOf(Pezzo.Testo(json), Pezzo.Fine(ModelloFinto.CONSUMO)) }

    private fun casa() {
        servizi.aree.avvia()
        val schermate = servizi.aree.schermate
        schermo.runOnUiThread {
            schermo.activity.setContent {
                val pila by servizi.navigazione.pila.collectAsState()
                val cima = pila.last()
                AmbienteFilo(servizi.bozza, sfondo = null) { (schermate.find { it.nome == cima.schermata && it.nome == MettiRiquadro.SCHERMATA } ?: schermate.first { it.nome == Navigazione.CASA }).contenuto(cima.argomento) }
            }
        }
        app.forEach { aspetta(it.nome) }
    }

    private fun chiedi(richiesta: String) = runBlocking { servizi.esegui(servizi.aree.azioni.first { it is MettiRiquadro }, JSONObject().put("richiesta", richiesta), daFuori = false).evento }
    private fun annulla(id: Long) = runBlocking { servizi.filo.annulla(id) }

    private fun metti(righe: String, altro: String = "") = servizi.impostazioni.scrivi(Riquadro.DESCRIZIONE, """{"nome":"Prova",$altro"righe":$righe}""")

    private fun trascina(da: String, a: Offset) {
        val strada = a - dove(da).center
        schermo.onNodeWithText(da).performTouchInput {
            down(center)
            advanceEventTime(viewConfiguration.longPressTimeoutMillis + 100)
            repeat(20) { moveBy(strada / 20f, 16) }
            up()
        }
        schermo.waitForIdle()
    }

    @Test
    fun `si chiede, si guarda, si cambia, si mette, e si toglie potendolo rimettere`() {
        casa()
        assertNull("senza una richiesta non c'è", riquadri.dove.value)
        servizi.navigazione.apri(Navigazione.FILO)
        risponde("""{"nome":"Prossimo impegno","righe":[[{"parte":"impegno"}],[{"parte":"ora","misura":"enorme","secondi":true}]]}""")
        chiedi("il prossimo impegno e l'ora")
        aspetta("10:20:00")
        aspetta(DENTISTA)
        assertNull("prima si guarda: in casa non c'è ancora", riquadri.attuale)

        risponde("""{"nome":"Prossimo impegno","righe":[[{"parte":"impegno"}],[{"parte":"ora","misura":"grande"}]],"nota":"Ho tolto i secondi."}""")
        barra.performTextInput("togli i secondi")
        schermo.onNodeWithContentDescription("Invia").performClick()
        aspetta("Ho tolto i secondi.")
        aspetta("10:20")
        assertTrue("sa cosa sta cambiando", "\"secondi\":true" in (modello.richieste.last().messaggi.single() as Messaggio.DellUtente).testo)
        tocca("Mettilo in casa")
        aspetta("Telefono")
        aspetta("oggi alle 16:30, via Roma 44")
        assertEquals("composto una volta, il modello non serve più", 2, modello.richieste.size)

        premiALungo(DENTISTA)
        tocca("Togli")
        nonSiVede(DENTISTA)
        schermo.waitUntil(5_000) { (filo.last().cosa as CosaNelFilo.Azione).testo.startsWith("Tolto dalla casa") }
        val tolto = filo.last()
        assertEquals("Rimetti", (tolto.cosa as CosaNelFilo.Azione).disfa?.parola)
        annulla(tolto.id)
        aspetta(DENTISTA)
        assertEquals(2, modello.richieste.size)
    }

    @Test
    fun `un tocco apre la fonte, e portato sulla barra diventa l'argomento`() {
        metti("""[[{"parte":"impegno"}]]""")
        casa()
        tocca(DENTISTA)
        val partito = shadowOf(schermo.activity.application).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW to "content://com.android.calendar/events/7", partito.action to partito.dataString)
        trascina(DENTISTA, barra.fetchSemanticsNode().boundsInRoot.center)
        assertEquals("Il riquadro di casa «Prova»:\n$DENTISTA, oggi alle 16:30, via Roma 44", (servizi.bozza.contenuto.value.allegati.single() as Allegato.Testo).testo)
    }

    @Test
    fun `trascinato sulle app va sotto la riga, trascinato in alto torna sopra`() {
        metti("""[[{"parte":"testo","testo":"Chiama la nonna"}]]""")
        casa()
        aspetta("Chiama la nonna")
        val sopra = dove("Chiama la nonna")
        val telefono = dove("Telefono")
        trascina("Chiama la nonna", telefono.center)
        schermo.waitUntil(5_000) { dove("Chiama la nonna").top > sopra.top + 20 }
        assertEquals("le app non si muovono", telefono, dove("Telefono"))
        trascina("Chiama la nonna", Offset(200f, 150f))
        schermo.waitUntil(5_000) { dove("Chiama la nonna") == sopra }
    }

    @Test
    fun `un passo si spunta con un tocco, e resta spuntato`() {
        metti("""[[{"parte":"passi","passi":["Passaporto","Caricatore"]}]]""")
        casa()
        tocca("○  Caricatore")
        aspetta("✓  Caricatore")
        assertEquals(listOf(false, true), (riquadri.attuale!!.parti.single().cosa as Cosa.Passi).passi.map { it.fatto })
    }

    @Test
    fun `una descrizione rovinata non rompe la casa, e la riga lo dice`() {
        servizi.impostazioni.scrivi(Riquadro.DESCRIZIONE, """{"nome":"Ora","righe":[[{"parte":"ora"}""")
        casa()
        tocca("Il riquadro di casa si è rovinato · Toglilo")
        nonSiVede("Il riquadro di casa si è rovinato · Toglilo")
        assertEquals("", servizi.impostazioni.leggi(Riquadro.DESCRIZIONE))
    }

    @Test
    fun `rovinata o esagerata non passa, e dice perché`() {
        fun parte(altro: String) = """{"righe":[[{"parte":$altro}]]}"""
        fun perche(json: String) = assertThrows(json.take(200), Rifiuto::class.java) { leggiDescrizione(json) }.message
        val lista = JSONArray(List(300) { "passo $it" })
        val attesi = mapOf(
            "" to "Il riquadro è scritto male",
            "<script>" to "Il riquadro è scritto male",
            """{"righe":[7]}""" to "Il riquadro è scritto male",
            """{"righe":[[],[]]}""" to "Il riquadro è vuoto",
            """{"righe":${JSONArray(List(5_000) { JSONArray().put(JSONObject().put("parte", "ora")) })}}""" to "Il riquadro ha 5000 righe: ce ne stanno al massimo 4",
            """{"righe":[[${List(9) { """{"parte":"ora"}""" }.joinToString(",")}]]}""" to "Una riga del riquadro ha 9 cose: ce ne stanno al massimo 3",
            parte("\"html\"") to "Non so mostrare «html»",
            parte("\"ora\",\"fuso\":\"Marte/Olimpo\"") to "Non conosco il fuso orario «Marte/Olimpo»",
            parte("\"meteo\",\"citta\":\"Atlantide\"") to "Non so dove sta Atlantide",
            parte("\"meteo\",\"citta\":\"Lodi\",\"lat\":1e9,\"lon\":2") to "Non so dove sta Lodi",
            parte("\"quotazione\",\"di\":\"../../x\"") to "Non conosco la quotazione di ../../X",
            parte("\"conto\",\"verso\":\"presto\"") to "Per il conto alla rovescia mi serve la data",
            parte("\"passi\",\"passi\":$lista") to "I passi sono 300: ce ne stanno al massimo 8",
            parte("\"testo\",\"testo\":\"${"a".repeat(9_000)}\"") to "È troppo lungo il testo: 9000 lettere, ce ne stanno 200",
        )
        assertEquals(attesi.values.toList(), attesi.keys.map(::perche))
        val buona = leggiDescrizione(parte("\"testo\",\"testo\":\"<b>ciao</b>\",\"misura\":\"gigantesca\",\"colore\":\"#ff0000\""))
        assertEquals(Parte(Cosa.Testo("<b>ciao</b>")), buona.parti.single())
        assertEquals(buona, leggiDescrizione(buona.inJson().toString()))
    }

    @Test
    fun `ciò che nessuna parte sa mostrare Filo lo dice, e tiene il conto`() {
        risponde("""{"righe":[],"manca":["passi fatti"],"nota":"Posso metterci una lista di passi da spuntare."}""")
        val riga = chiedi("quanti passi ho fatto oggi").cosa as CosaNelFilo.Azione
        assertEquals("Nel riquadro non so ancora mostrare: passi fatti. Posso metterci una lista di passi da spuntare.", riga.testo)
        risponde("""{"nome":"Meteo","righe":[[{"parte":"meteo","citta":"Torino","lat":45.07,"lon":7.68}]],"manca":["azioni in borsa"]}""")
        val vicina = chiedi("il meteo di Torino e le azioni Apple")
        assertEquals("Nel riquadro non so ancora mostrare: azioni in borsa. La cosa più vicina: Meteo", (vicina.cosa as CosaNelFilo.Azione).testo)
        chiedi("le azioni")
        assertEquals(listOf("azioni in borsa" to 2, "passi fatti" to 1), riquadri.mancanti())
        assertNull(riquadri.attuale)
        runBlocking { servizi.segui(vicina.id, (vicina.cosa as CosaNelFilo.Azione).seguiti.single()) }
        assertEquals(MettiRiquadro.SCHERMATA, servizi.navigazione.pila.value.last().schermata)
    }

    @Test
    fun `se il modello risponde male due volte Filo lo dice, e non cambia niente`() {
        metti("""[[{"parte":"ora"}]]""")
        risponde("""{"righe":[[{"parte":"video"}]]}""")
        val riga = chiedi("un video").cosa as CosaNelFilo.Azione
        assertEquals("Non so mostrare «video»" to listOf("Riprova"), riga.testo to riga.seguiti.map { it.testo })
        assertEquals("col motivo, una volta sola", 2, modello.richieste.size)
        assertEquals("Prova", riquadri.attuale?.nome)
    }

    @Test
    @Config(qualifiers = "w411dp-h320dp-mdpi")
    fun `su uno schermo basso cede il posto lui`() {
        metti("""[[{"parte":"ora","misura":"enorme"}],[{"parte":"testo","testo":"Prima"}],[{"parte":"testo","testo":"Seconda"}],[{"parte":"testo","testo":"Terza"}]]""")
        casa()
        assertTrue(barra.isDisplayed())
        for (testo in listOf("10:20", "Prima", "Terza")) assertTrue(testo, schermo.onAllNodesWithText(testo).fetchSemanticsNodes(atLeastOneRootRequired = false).none { it.layoutInfo.isPlaced })
    }
}
