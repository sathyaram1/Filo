package red.filo.app.aree.impegni

import android.app.Application
import android.content.ComponentName
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.provider.CalendarContract
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.TimeZone
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.fai
import red.filo.app.comune.nelFilo
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.ModelloFinto

/** Il calendario di Android, con gli eventi che gli dà la prova. */
class CalendarioDiProva : ContentProvider() {
    val eventi = mutableListOf<Map<String, Any?>>()
    override fun query(uri: Uri, campi: Array<String>?, dove: String?, con: Array<String>?, ordine: String?): Cursor = MatrixCursor(campi!!).apply {
        if ("instances" !in uri.path!!) return@apply addRow(arrayOf("Lavoro"))
        val (da, a) = uri.pathSegments.takeLast(2).map { it.toLong() }
        eventi.filter { it[Instances.BEGIN] as Long <= a && it[Instances.END] as Long >= da }.forEach { e -> addRow(campi.map { e[it] }) }
    }
    override fun onCreate() = true
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, dove: String?, con: Array<String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, dove: String?, con: Array<String>?) = 0
}

@RunWith(AndroidJUnit4::class)
class CalendarioTest {
    private val fuso = TimeZone.getDefault()
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()
    private val modello = ModelloFinto(emptyList())
    private val domande = DomandeFinte()
    private lateinit var t: Telefonino

    @Before
    fun prepara() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val mappe = ComponentName("finta.mappe", "finta.mappe.Mappa")
        shadowOf(app.packageManager).apply {
            addActivityIfNotPresent(mappe)
            addIntentFilterForActivity(mappe, IntentFilter(Intent.ACTION_VIEW).apply { addCategory(Intent.CATEGORY_DEFAULT); addDataScheme("geo") })
        }
        t = Telefonino(modello, il("2026-12-28T15:10"), object : Area {
            override val nome = "domande_finte"
            override fun domande(servizi: Servizi) = domande
        })
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
    }

    @After
    fun chiudi() {
        t.chiudi()
        TimeZone.setDefault(fuso)
    }

    private fun evento(titolo: String, da: Long, a: Long, luogo: String? = null, intero: Boolean = false, come: Map<String, Any> = emptyMap()) {
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to da, Instances.END to a, Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to if (intero) 1 else 0) + come
    }

    private fun chiedi(vararg argomenti: Pair<String, Any>) = runBlocking { t.servizi.aree.azioni.first { it.nome == "leggi_calendario" }.fai(JSONObject(argomenti.toMap()), t.ora) }
    private fun testi() = t.proposte().map { it.testo }

    @Test
    fun `dice gli impegni dei giorni chiesti, e di uno privato solo che è occupato`() {
        evento("Dentista", il("2026-12-31T09:00"), il("2026-12-31T10:00"), "via Roma 44")
        evento("Colloquio segreto", il("2026-12-31T15:00"), il("2026-12-31T16:00"), "via Po 1", come = mapOf(Instances.ACCESS_LEVEL to Events.ACCESS_PRIVATE))
        evento("Rifiutato", il("2026-12-31T17:00"), il("2026-12-31T18:00"), come = mapOf(Instances.SELF_ATTENDEE_STATUS to CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED))
        // Tutto il giorno è scritto in ora di Greenwich: a Roma non deve cadere anche nel giorno accanto.
        fun mezzanotte(giorno: String) = LocalDate.parse(giorno).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
        evento("Capodanno", mezzanotte("2027-01-01"), mezzanotte("2027-01-02"), intero = true)
        evento("Turno di notte", il("2027-01-01T22:00"), il("2027-01-02T06:00"))
        assertEquals(
            listOf(
                "Calendari letti: Lavoro.",
                "giovedì 31 dicembre 2026: 9:00-10:00 Dentista (via Roma 44); 15:00-16:00 occupato",
                "venerdì 1 gennaio 2027: tutto il giorno Capodanno; 22:00-24:00 Turno di notte",
                "sabato 2 gennaio 2027: da prima-6:00 Turno di notte",
                "domenica 3 gennaio 2027: niente in calendario",
            ),
            chiedi("dal" to "2026-12-31", "al" to "2027-01-03").frase.lines(),
        )
    }

    @Test
    fun `senza permesso la domanda resta, e al sì riparte da sola`() = runBlocking {
        t.servizi.permessi.stati.clear()
        t.servizi.permessi.risposta = StatoPermesso.NEGATO
        val domanda = t.filo.aggiungi(CosaNelFilo.Domanda("sono libero giovedì?"))
        val manca = chiedi("dal" to "2026-12-31") as EsitoAzione.NonRiuscita
        assertEquals("Per risponderti devo leggere il calendario", manca.frase)
        assertEquals("chiede solo al tocco", emptyList<Permesso>(), t.servizi.permessi.chiesti)
        t.filo.aggiungi(manca.nelFilo("leggi_calendario", domanda.id))

        t.tocca(t.righe.single(), "Consenti")
        assertEquals("Senza il calendario non posso saperlo", t.righe.single().testo)
        assertEquals(listOf("Consenti"), t.righe.single().parole)
        t.servizi.permessi.risposta = StatoPermesso.DATO
        t.tocca(t.righe.single(), "Consenti")
        assertEquals(listOf("sono libero giovedì?"), domande.mandate.map { it.testo })
        assertEquals("quella di prima non resta doppia", emptyList<CosaNelFilo>(), t.filo.cose)
    }

    @Test
    fun `la strada viene anche dal calendario, e al modello gli impegni non vanno`() {
        evento("Dentista Rossi", il("2026-12-28T16:00"), il("2026-12-28T17:00"), "via Roma 44")
        evento("Chiamata", il("2026-12-28T16:05"), il("2026-12-28T17:00"), "https://incontri.com/via-finta-1")
        assertEquals(listOf("Dentista Rossi, via Roma 44 · Portami"), testi())
        t.arriva("ciao, come va?", "Ada")
        modello.pezzi = listOf(Pezzo.Testo("""{"perche":"","impegni":[]}"""), Pezzo.Fine(ModelloFinto.CONSUMO))
        t.leggi()
        assertEquals(1, modello.richieste.size)
        assertFalse("Dentista" in modello.richieste.single().let { it.istruzioni + (it.messaggi.single() as Messaggio.DellUtente).testo })
        assertEquals("la strada non chiede il permesso da sé", emptyList<Permesso>(), t.servizi.permessi.chiesti)
    }

    @Test
    fun `lo stesso impegno nel messaggio e nel calendario è uno solo, all'ora del messaggio`() {
        evento("Incontro Bruni", il("2026-12-28T16:00"), il("2026-12-28T17:00"), "via Verdi 8")
        t.arriva("meglio alle 18", "Bruni")
        modello.pezzi = listOf(Pezzo.Testo("""{"perche":"","impegni":[{"tipo":"nuovo","cosa":"Bruni","giorno":"oggi","ora":"18:00","certa":true}]}"""), Pezzo.Fine(ModelloFinto.CONSUMO))
        t.leggi()
        assertEquals("niente strada per l'ora vecchia", listOf("Bruni alle 18:00 · Ricordamelo"), testi())
        assertTrue("(nel calendario: 16:00)" in t.proposte().single().menu!!.spiegazione!!)
        t.ora = il("2026-12-28T17:05")
        assertEquals("l'indirizzo lo sa il calendario", listOf("Bruni, via Verdi 8 · Portami"), testi())
    }
}
