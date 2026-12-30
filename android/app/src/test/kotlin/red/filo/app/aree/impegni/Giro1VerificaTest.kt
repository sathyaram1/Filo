package red.filo.app.aree.impegni

import android.app.Application
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.provider.CalendarContract
import android.provider.CalendarContract.Instances
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.TimeZone
import kotlinx.coroutines.flow.first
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
import org.robolectric.shadows.ShadowAlarmManager
import red.filo.app.aree.casa.daDire
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.fai
import red.filo.app.finti.ModelloFinto

/**
 * #3580, giro 1: ogni caso comincia col posto del suo rilievo nella critica. Per lanciarla si copia in
 * android/app/src/test/kotlin/red/filo/app/aree/impegni/Giro1VerificaTest.kt, poi `npm run android:test -- --tests '*Giro1Verifica*'`.
 */
@RunWith(AndroidJUnit4::class)
class Giro1VerificaTest {
    private val fuso = TimeZone.getDefault()
    private val modello = ModelloFinto(emptyList())
    private lateinit var t: Telefonino
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val calendario = Robolectric.buildContentProvider(CalendarioDiProva::class.java).create(CalendarContract.AUTHORITY).get()

    @Before
    fun prepara() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        val mappe = ComponentName("finta.mappe", "finta.mappe.Mappa")
        shadowOf(app.packageManager).apply {
            addActivityIfNotPresent(mappe)
            addIntentFilterForActivity(mappe, IntentFilter(Intent.ACTION_VIEW).apply { addCategory(Intent.CATEGORY_DEFAULT); addDataScheme("geo") })
        }
        ShadowAlarmManager.setCanScheduleExactAlarms(true)
        t = Telefonino(modello, il("2026-12-28T10:00"))
        t.servizi.permessi.stati[Permesso.CALENDARIO] = StatoPermesso.DATO
    }

    @After
    fun chiudi() {
        t.chiudi()
        TimeZone.setDefault(fuso)
    }

    private fun messaggio(testo: String, vararg impegni: String, chat: String = "Bruni") {
        t.arriva(testo, chat)
        modello.pezzi = listOf(Pezzo.Testo("""{"perche":"","impegni":[${impegni.joinToString(",")}]}"""), Pezzo.Fine(ModelloFinto.CONSUMO))
        t.leggi()
    }

    private fun letto(cosa: String, giorno: String, ora: String, tipo: String = "nuovo", di: String = "", certa: Boolean = true, altre: String = "", luogo: String = "") =
        """{"tipo":"$tipo","di":"$di","cosa":"$cosa","giorno":"$giorno","ora":"$ora","certa":$certa,"parole":"","altre":[$altre],"luogo":"$luogo","zona":"","citta":""}"""

    private fun evento(titolo: String, da: String, a: String, luogo: String?) {
        calendario.eventi += mapOf(Instances.EVENT_ID to calendario.eventi.size + 1L, Instances.TITLE to titolo, Instances.BEGIN to il(da), Instances.END to il(a), Instances.EVENT_LOCATION to luogo, Instances.ALL_DAY to 0)
    }

    private fun testi() = t.proposte().map { it.testo }
    private fun tocca(proposta: String) = runBlocking { t.proposte().first { it.testo == proposta }.alTocco() }
    private fun suonata() = avvisi.activeNotifications.filter { it.tag?.startsWith("impegno:") == true }.map { it.notification.extras.getCharSequence("android.title").toString() + " / " + it.notification.extras.getCharSequence("android.text") }
    private fun azione(nome: String, vararg a: Pair<String, Any>) = runBlocking { t.servizi.aree.azioni.first { it.nome == nome }.fai(JSONObject(a.toMap()), t.ora) }

    /** Ciò che la casa mostra davvero, tolti i tipi spenti. */
    private fun inCasa() = runBlocking { daDire(t.proposte(), t.servizi.archivio.scelte().di(RigaScelta.Dove.RIGA).first(), emptySet(), t.ora) }?.testo

    private fun brunoAlle16() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        tocca("Bruni alle 16:00 · Ricordamelo")
    }

    @Test
    fun `r2 spostato e non ancora toccato - l'avviso dice l'ora nuova`() {
        brunoAlle16()
        messaggio("meglio alle 17", letto("", "", "17:00", tipo = "cambia", di = "a1"))
        t.ora = il("2026-12-28T15:30")
        runBlocking { t.pezzi.agenda.suona() }
        assertTrue("l'avviso tace l'ora nuova: ${suonata()}", suonata().single().contains("17:00"))
    }

    @Test
    fun `r2 dopo l'avviso lo spostamento si puo ancora accettare`() {
        brunoAlle16()
        messaggio("meglio alle 17", letto("", "", "17:00", tipo = "cambia", di = "a1"))
        t.ora = il("2026-12-28T15:31")
        assertTrue("dell'ora nuova non resta niente", inCasa()?.contains("17:00") == true)
    }

    @Test
    fun `r2 disdetto e non ancora toccato - l'avviso non suona come se fosse confermato`() {
        brunoAlle16()
        messaggio("non posso piu", letto("", "", "", tipo = "disdice", di = "a1"))
        t.ora = il("2026-12-28T15:30")
        runBlocking { t.pezzi.agenda.suona() }
        assertFalse(suonata().singleOrNull() == "Bruni alle 16:00 / null")
    }

    @Test
    fun `r3 due no ai promemoria - nel filo non ne arrivano altri`() {
        messaggio("alle 16", letto("Bruni", "oggi", "16:00"))
        messaggio("alle 18", letto("Ada", "oggi", "18:00"), chat = "Ada")
        repeat(2) { runBlocking { t.proposte().first().alVia!!() } }
        messaggio("alle 20 cena", letto("Cena", "oggi", "20:00"), chat = "Ivo")
        assertEquals(null, inCasa())
        assertFalse("nel filo c'è ancora una proposta", t.righe.any { "Ricordamelo" in it.parole })
    }

    @Test
    fun `r4 lo stesso impegno da due chat - lo sposta anche la seconda`() {
        messaggio("gita giovedi 7:45", letto("Gita", "giovedì", "07:45"), chat = "Classe")
        messaggio("la gita e giovedi 7:45", letto("Gita", "giovedì", "07:45"), chat = "Ada")
        assertEquals(1, testi().size)
        // Come risponde il modello vero: con «impegni» vuoto non ha un id da dare, e il giorno non lo ripete.
        val nota = "\"impegni\"" in runBlocking { t.pezzi.agenda.dellaChat("finta.Chat|Ada") }.let { if (it.isEmpty()) "" else "\"impegni\"" }
        messaggio("la gita e alle 8", letto("Gita", "non detto", "08:00", tipo = "cambia", di = if (nota) "a1" else ""), chat = "Ada")
        assertEquals(listOf("Gita, giovedì 31 alle 8:00 · Ricordamelo"), testi())
    }

    @Test
    fun `r4 un promemoria chiesto a parole e confermato da un messaggio - lo spostamento si propone`() {
        azione("metti_promemoria", "cosa" to "Ritiro Leo", "impegno" to "2026-12-28T16:30")
        messaggio("il ritiro di Leo e alle 16:30", letto("Ritiro Leo", "oggi", "16:30"), chat = "Maestra")
        assertEquals(emptyList<String>(), testi())
        val suo = runBlocking { t.pezzi.agenda.dellaChat("finta.Chat|Maestra") }.isNotEmpty()
        messaggio("oggi si esce alle 15:30", if (suo) letto("", "", "15:30", tipo = "cambia", di = "a1") else letto("Ritiro Leo", "oggi", "15:30"), chat = "Maestra")
        assertEquals(listOf("Ritiro Leo passa alle 15:30 · Sposta"), testi())
    }

    @Test
    fun `r5 disdetto e poi riconfermato - non resta «Non si fa piu»`() {
        brunoAlle16()
        messaggio("non posso piu", letto("", "", "", tipo = "disdice", di = "a1"))
        assertEquals("Non si fa più: Bruni alle 16:00 · Togli il promemoria", inCasa())
        messaggio("anzi ci sono, alle 16 come d'accordo", letto("Bruni", "oggi", "16:00"))
        assertEquals(null, inCasa())
    }

    @Test
    fun `r6 due impegni alla stessa ora nella stessa citta restano due`() {
        messaggio("alle 16 in via Verdi 8, Milano", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8, Milano"))
        messaggio("visita oggi alle 16, via Roma 3 Milano", letto("Dentista", "oggi", "16:00", luogo = "via Roma 3, Milano"), chat = "Studio Denti")
        assertEquals(2, testi().size)
    }

    @Test
    fun `r6 un evento del calendario nella stessa citta tiene la sua strada`() {
        evento("Dentista", "2026-12-28T17:00", "2026-12-28T18:00", "Via Roma 3, 20121 Milano MI, Italia")
        messaggio("alle 18 in via Verdi 8, Milano", letto("Bruni", "oggi", "18:00", luogo = "via Verdi 8, Milano"))
        val spiega = t.proposte().first { "Ricordamelo" in it.testo }.menu!!.spiegazione!!
        assertFalse("dice un'ora del calendario che è di un altro", "nel calendario" in spiega)
        t.ora = il("2026-12-28T16:10")
        assertEquals("Dentista, Via Roma 3, 20121 Milano MI, Italia · Portami", testi().first())
    }

    @Test
    fun `r7 un posto nuovo col promemoria gia messo - la strada non porta a quello vecchio`() {
        messaggio("alle 16 in via Verdi 8", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8"))
        tocca("Bruni alle 16:00 · Ricordamelo")
        messaggio("vieni in via Po 40 invece, stessa ora", letto("Bruni", "non detto", "", tipo = "cambia", di = "a1", luogo = "via Po 40"))
        t.ora = il("2026-12-28T15:10")
        assertFalse("porta al posto vecchio", testi().any { "via Verdi 8" in it })
    }

    @Test
    fun `r8 due no alla strada - nell'ora prima resta il promemoria`() {
        runBlocking { t.pezzi.rifiuti.no(Rifiuti.STRADA, "x", 2) }
        messaggio("alle 16 in via Verdi 8", letto("Bruni", "oggi", "16:00", luogo = "via Verdi 8"))
        t.ora = il("2026-12-28T14:50")
        assertEquals("Bruni alle 16:00 · Ricordamelo", inCasa())
        t.ora = il("2026-12-28T15:05")
        assertEquals("Bruni alle 16:00 · Ricordamelo", inCasa())
    }

    @Test
    fun `r9 disdetto senza promemoria - il calendario non ripropone la strada`() {
        evento("Bruni", "2026-12-28T16:00", "2026-12-28T17:00", "via Mazzini 12")
        messaggio("alle 16 da me", letto("Bruni", "oggi", "16:00"))
        messaggio("oggi non posso piu, annullo", letto("", "", "", tipo = "disdice", di = "a1"))
        t.ora = il("2026-12-28T15:10")
        assertEquals(emptyList<String>(), testi())
    }

    @Test
    fun `r10 un'altra lettura dell'ora gia passata non si offre`() {
        messaggio("ci vediamo alle 4", letto("Bruni", "oggi", "16:00", certa = false, altre = "\"04:00\""))
        assertFalse("Alle 4:00" in t.proposte().single().menu!!.voci.map { it.testo })
        assertFalse("Alle 4:00" in t.righe.single().parole)
    }

    @Test
    fun `r11 chiesto a parole su una proposta e annullato - la proposta torna`() {
        messaggio("il ritiro e alle 16:30", letto("Ritiro", "oggi", "16:30"))
        val e = azione("metti_promemoria", "cosa" to "Ritiro", "impegno" to "2026-12-28T16:30") as EsitoAzione.Fatta
        runBlocking { t.servizi.aree.azioni.first { it.nome == "metti_promemoria" }.annulla(e.ricevuta!!) }
        assertEquals(listOf("Ritiro alle 16:30 · Ricordamelo"), testi())
    }

    @Test
    fun `r12 un indirizzo di Internet non si propone come posto`() {
        messaggio("ritiri il premio oggi alle 10:50", letto("Ritiro premio", "oggi", "10:50", luogo = "premi-poste.shop/ritira"), chat = "Premi")
        assertFalse(testi().any { "premi-poste.shop" in it })
    }

    @Test
    fun `r13 a filtro spento cio che viene dalle notifiche resta sul telefono`() {
        messaggio("visita alle 16 in via Verdi 8", letto("Visita", "oggi", "16:00", luogo = "via Verdi 8"), chat = "Studio")
        t.filtro.acceso = false
        assertTrue((azione("elenca_promemoria") as EsitoAzione.Fatta).soloQui)
    }
}
