package red.filo.app.aree.azioni

import android.app.AlarmManager
import android.app.Application
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.Settings
import android.telephony.TelephonyManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Calendar
import java.util.TimeZone
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowCameraCharacteristics
import red.filo.app.aree.azioni.RubricaDiProva.Riga
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.allegatiInTesto
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Evento
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.esegui
import red.filo.app.comune.fai
import red.filo.app.comune.nelFilo
import red.filo.app.comune.segui
import red.filo.app.finti.DomandeFinte
import red.filo.app.finti.ServiziFinti

/** Ogni azione dall'inizio alla fine: cosa chiede ad Android, cosa scrive nel filo, cosa succede se l'app manca. */
@RunWith(AndroidJUnit4::class)
class AzioniTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private var adesso = 0L
    private val domande = DomandeFinte()
    private val servizi = ServiziFinti(app, listOf(AzioniAllOra { adesso }, object : Area {
        override val nome = "chiedi"
        override fun domande(servizi: Servizi) = domande
    }))
    private val permessi = servizi.permessi
    private val fuso = TimeZone.getDefault()

    @Before
    fun telefono() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        alle("2026-12-27T21:40") // Domenica.
        Davanti.adesso.value = true
        shadowOf(app).checkActivities(true)
        shadowOf(app.getSystemService(TelephonyManager::class.java)).setSimCountryIso("it")
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        app.installa("Orologio", prende = listOf(AlarmClock.ACTION_SET_TIMER, AlarmClock.ACTION_SET_ALARM, AlarmClock.ACTION_SHOW_ALARMS, AlarmClock.ACTION_SHOW_TIMERS).map { filtro(it) }.toTypedArray())
        app.installa("SMS", prende = arrayOf(filtro(Intent.ACTION_SENDTO, "smsto")))
        app.installa("Telefono", prende = arrayOf(filtro(Intent.ACTION_DIAL), filtro(Intent.ACTION_DIAL, "tel")))
        app.installa("Browser", prende = arrayOf(filtro(Intent.ACTION_VIEW, "https"), filtro(Intent.ACTION_VIEW, "http")))
    }

    @After
    fun rimetti() {
        TimeZone.setDefault(fuso)
        Davanti.adesso.value = false
        servizi.chiudi()
    }

    private fun alle(momento: String) { adesso = millis(momento) }
    private fun millis(momento: String) = LocalDateTime.parse(momento).atZone(ZoneId.of("Europe/Rome")).toInstant().toEpochMilli()

    /** Senza [daFuori] è come dopo il sì: qui si guarda cosa fa l'azione, e non se chiede. */
    private suspend fun fa(nome: String, vararg argomenti: Pair<String, Any>, daFuori: Boolean = false, scritta: Long = adesso): Long {
        val azione = servizi.aree.azioni.first { it.nome == nome }
        val detti = JSONObject(argomenti.toMap())
        return if (daFuori) servizi.esegui(azione, detti, true, scritta).evento.id else servizi.filo.aggiungi(azione.fai(detti, scritta).nelFilo(nome, domanda = null)).id
    }

    private suspend fun riga(id: Long) = servizi.filo.leggi(id)!!.cosa as CosaNelFilo.Azione
    private suspend fun testo(id: Long) = riga(id).testo
    private suspend fun parole(id: Long) = riga(id).seguiti.map { it.testo }
    private suspend fun tocca(id: Long, parola: String) = servizi.segui(id, riga(id).seguiti.first { it.testo.startsWith(parola) })
    private fun aperto(): Intent? = shadowOf(app).nextStartedActivity
    private fun installaWhatsApp() = app.installa("WhatsApp", "com.whatsapp", filtro(Intent.ACTION_VIEW, "whatsapp"), filtro(Intent.ACTION_SEND, tipo = "text/plain"))

    @Test
    fun `il timer va nell'orologio col suo nome, si conta da quando l'hai scritto, e la riga non lo dà per fatto`() = runTest {
        val id = fa("metti_timer", "minuti" to 20, "nome" to "tubo")
        aperto()!!.run {
            assertEquals(AlarmClock.ACTION_SET_TIMER, action)
            assertEquals(listOf(1200, "tubo", true), listOf(getIntExtra(AlarmClock.EXTRA_LENGTH, 0), getStringExtra(AlarmClock.EXTRA_MESSAGE), getBooleanExtra(AlarmClock.EXTRA_SKIP_UI, false)))
        }
        assertEquals("Chiesto all'orologio: timer di 20 minuti, tubo, finisce alle 22:00", testo(id))
        assertNull("un timer non si annulla da qui", riga(id).disfa)
        servizi.segui(id, riga(id).tocco!!)
        assertEquals(AlarmClock.ACTION_SHOW_TIMERS, aperto()!!.action)

        fa("metti_timer", "minuti" to 20, scritta = adesso - 5 * 60_000)
        assertEquals("rimasta in coda cinque minuti", 15 * 60, aperto()!!.getIntExtra(AlarmClock.EXTRA_LENGTH, 0))
        assertTrue(testo(fa("metti_timer", "minuti" to 20, scritta = adesso - 30 * 60_000)).startsWith("Il momento è passato"))
        assertNull(aperto())
    }

    @Test
    fun `la sveglia dice giorno e ora, ed è messa solo se il telefono lo conferma`() = runTest {
        val id = fa("metti_sveglia", "ora" to "05:20")
        aperto()!!.run { assertEquals(listOf(5, 20), listOf(getIntExtra(AlarmClock.EXTRA_HOUR, -1), getIntExtra(AlarmClock.EXTRA_MINUTES, -1))) }
        assertEquals("Chiesta all'orologio: sveglia domani, lunedì, alle 5:20", testo(id))
        assertEquals(listOf("Controlla"), parole(id))

        val prossima = AlarmManager.AlarmClockInfo(millis("2026-12-28T05:20"), null)
        app.getSystemService(AlarmManager::class.java).setAlarmClock(prossima, PendingIntent.getBroadcast(app, 0, Intent("x"), PendingIntent.FLAG_IMMUTABLE))
        assertEquals("Sveglia domani, lunedì, alle 5:20", testo(fa("metti_sveglia", "ora" to "05:20")))
        aperto()

        fa("metti_sveglia", "ora" to "7:00", "ripeti" to "lunedì, domenica")
        assertEquals(setOf(Calendar.SUNDAY, Calendar.MONDAY), aperto()!!.getIntegerArrayListExtra(AlarmClock.EXTRA_DAYS)!!.toSet())
    }

    @Test
    fun `una sveglia che suonerebbe nel giorno sbagliato non si mette`() = runTest {
        app.installa("Calendario", prende = arrayOf(filtro(Intent.ACTION_INSERT, tipo = "vnd.android.cursor.dir/event")))
        val lontana = fa("metti_sveglia", "ora" to "07:00", "giorno" to "giovedì")
        assertNull("suonerebbe domattina", aperto())
        assertEquals(listOf("Fanne un evento"), parole(lontana))

        alle("2026-12-28T00:30")
        val diNotte = fa("metti_sveglia", "ora" to "07:00", "giorno" to "domani")
        assertNull(aperto())
        assertEquals(listOf("Oggi, lunedì", "Domani, martedì"), parole(diNotte))
        tocca(diNotte, "Oggi")
        assertEquals(7, aperto()!!.getIntExtra(AlarmClock.EXTRA_HOUR, -1))
        assertEquals("Chiesta all'orologio: sveglia oggi, lunedì, alle 7:00", testo(diNotte))
    }

    @Test
    fun `il messaggio si apre sulla persona giusta col testo scritto, e la riga dice preparato`() = runTest {
        permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        RubricaDiProva.con(Riga("Anna Bruni", "333 123 4567"), Riga("Ditta Bruni", "051 123456", Phone.TYPE_WORK))
        val sms = fa("prepara_messaggio", "persona" to "anna", "testo" to "Arrivo tardi & piove")
        aperto()!!.run { assertEquals("smsto:+393331234567" to "Arrivo tardi & piove", dataString to getStringExtra("sms_body")) }
        assertEquals("senza WhatsApp non lo si nomina", "Preparato per Anna Bruni su SMS: «Arrivo tardi & piove»", testo(sms))

        installaWhatsApp()
        val id = fa("prepara_messaggio", "persona" to "Ana Bruni", "testo" to "Arrivo & torno", "app" to "whatsapp")
        aperto()!!.run {
            assertEquals("com.whatsapp", `package`)
            val dati = Uri.parse("https://x/?" + data!!.encodedQuery)
            assertEquals("393331234567" to "Arrivo & torno", dati.getQueryParameter("phone") to dati.getQueryParameter("text"))
        }
        assertEquals("Preparato per Anna Bruni su WhatsApp: «Arrivo & torno»", testo(id))
        servizi.segui(id, riga(id).tocco!!)
        assertEquals("il tocco la riapre", "com.whatsapp", aperto()!!.`package`)

        // Un gruppo: nessun nome da fuori, si apre la scelta delle chat.
        fa("prepara_messaggio", "gruppo" to "Calcetto", "testo" to "Ci sono")
        aperto()!!.run { assertEquals(listOf(Intent.ACTION_SEND, "com.whatsapp", "Ci sono"), listOf(action, `package`, getStringExtra(Intent.EXTRA_TEXT))) }
    }

    @Test
    fun `se l'app nominata manca lo dice, e l'altra strada ha già il testo`() = runTest {
        val id = fa("prepara_messaggio", "persona" to "3331234567", "testo" to "Ciao", "app" to "whatsapp")
        assertNull(aperto())
        assertEquals("WhatsApp non c'è su questo telefono" to listOf("Scrivi un SMS"), testo(id) to parole(id))
        tocca(id, "Scrivi un SMS")
        assertEquals("Ciao", aperto()!!.getStringExtra("sms_body"))
        assertTrue(testo(id).startsWith("Preparato per +39"))
    }

    @Test
    fun `fra due persone con lo stesso nome chiede, poi va alla più usata, e Cambia impara`() = runTest {
        permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        RubricaDiProva.con(Riga("Anna Bruni", "3331111111"), Riga("Anna Rossi", "3332222222"), Riga("Anna Bruni", "+39 333 1111111", chiave = "doppia"))
        val prima = fa("prepara_messaggio", "persona" to "Anna", "testo" to "Ciao")
        assertNull("mai usate: indovinare non è una scelta", aperto())
        assertTrue(riga(prima).daScegliere)
        assertEquals("la stessa persona salvata due volte è una", 2, parole(prima).size)
        tocca(prima, "Anna Bruni")
        assertEquals("smsto:+393331111111", aperto()!!.dataString)

        val dopo = fa("prepara_messaggio", "persona" to "Anna", "testo" to "Esco")
        assertEquals("smsto:+393331111111", aperto()!!.dataString)
        assertTrue(testo(dopo), testo(dopo).startsWith("Preparato per Anna Bruni, la persona a cui scrivi di più"))
        tocca(dopo, "Cambia")
        assertNull(aperto())
        assertEquals(1, parole(dopo).size)
        tocca(dopo, "Anna Rossi")
        aperto()!!.run { assertEquals("smsto:+393332222222" to "Esco", dataString to getStringExtra("sms_body")) }

        val ancora = fa("prepara_messaggio", "persona" to "Anna", "testo" to "Ciao")
        assertTrue("una volta ciascuna: di nuovo alla pari", riga(ancora).daScegliere)
    }

    @Test
    fun `la chiamata si prepara e basta, col prefisso della SIM, e i numeri brevi restano com'erano`() = runTest {
        val attesi = mapOf("333 123 4567" to "+393331234567", "051 123456" to "+39051123456", "+44 20 7946 0958" to "+442079460958", "0044 20 7946 0958" to "+442079460958", "112" to "112", "187" to "187")
        for ((scritto, composto) in attesi) {
            val id = fa("prepara_chiamata", "persona" to scritto)
            aperto()!!.run { assertEquals(Intent.ACTION_DIAL to composto, action to data!!.schemeSpecificPart) }
            assertTrue(testo(id).startsWith("Numero pronto: "))
        }
        shadowOf(app.getSystemService(TelephonyManager::class.java)).setSimCountryIso("ch")
        fa("prepara_chiamata", "persona" to "044 668 18 00")
        assertEquals("+41446681800", aperto()!!.data!!.schemeSpecificPart)
        // Un codice che certi telefoni eseguono appena composto.
        permessi.stati[Permesso.PERSONE] = StatoPermesso.DATO
        RubricaDiProva.con()
        fa("prepara_chiamata", "persona" to "*#06#")
        assertNull(aperto())
    }

    @Test
    fun `senza il permesso lo chiede al tocco e poi finisce la cosa, e dopo un no resta una strada`() = runTest {
        RubricaDiProva.con(Riga("Anna Bruni", "3331111111"))
        val id = fa("prepara_chiamata", "persona" to "anna")
        assertEquals("nessuna domanda prima del tocco", emptyList<Permesso>(), permessi.chiesti)
        tocca(id, Permesso.PERSONE.motivo)
        assertEquals("+393331111111", aperto()!!.data!!.schemeSpecificPart)

        permessi.stati.clear()
        permessi.risposta = StatoPermesso.NEGATO
        val no = fa("prepara_chiamata", "persona" to "anna")
        tocca(no, Permesso.PERSONE.motivo)
        assertNull(aperto())
        tocca(no, "Apri il telefono")
        assertEquals(Intent.ACTION_DIAL, aperto()!!.action)
    }

    @Test
    fun `apre l'app chiamata, sceglie fra due uguali, e se non c'è la cerca nel negozio`() = runTest {
        app.installa("Mappe", "uno.mappe")
        app.installa("Mappe", "due.mappe")
        app.installa("Negozio", prende = arrayOf(filtro(Intent.ACTION_VIEW, "market")))
        val id = fa("apri_app", "nome" to "mappe")
        assertNull(aperto())
        tocca(id, "Mappe (due.mappe)")
        assertEquals("due.mappe", aperto()!!.component!!.packageName)
        assertEquals("Aperta Mappe", testo(id))
        val dopo = fa("apri_app", "nome" to "mappe")
        assertEquals("due.mappe", aperto()!!.component!!.packageName)
        assertEquals("Cambia", parole(dopo).first())

        val manca = fa("apri_app", "nome" to "Scacchi")
        assertNull(aperto())
        tocca(manca, "Cerca nel negozio")
        assertEquals("market://search?q=Scacchi&c=apps", aperto()!!.dataString)

        app.installa("Scacchi")
        fa("apri_app", "nome" to "scacchi")
        assertEquals("appena installata si trova", "finta.scacchi", aperto()!!.component!!.packageName)
    }

    @Test
    fun `mappe, pannelli, impostazioni e link si aprono, e ciò che manca si dice`() = runTest {
        val nelBrowser = fa("apri_mappe", "meta" to "via Mazzini 12, Bologna")
        assertEquals("https", aperto()!!.scheme)
        assertEquals("Aperta la mappa nel browser su: via Mazzini 12, Bologna", testo(nelBrowser))
        app.installa("Mappe", prende = arrayOf(filtro(Intent.ACTION_VIEW, "geo")))
        fa("apri_mappe", "meta" to "via Mazzini 12, Bologna")
        assertEquals("geo:0,0?q=via%20Mazzini%2012%2C%20Bologna", aperto()!!.dataString)

        app.installa("Impostazioni", prende = listOf(Settings.ACTION_SETTINGS, Settings.ACTION_WIFI_SETTINGS, Settings.ACTION_DISPLAY_SETTINGS).map { filtro(it) }.toTypedArray())
        assertEquals("Aperto il pannello del Wi-Fi: lo cambi da lì", testo(fa("apri_pannello", "cosa" to "wifi")))
        assertEquals(Settings.ACTION_WIFI_SETTINGS, aperto()!!.action)
        assertEquals("Aperta la pagina dello schermo", testo(fa("apri_impostazioni", "pagina" to "schermo")))
        assertEquals(Settings.ACTION_DISPLAY_SETTINGS, aperto()!!.action)
        assertTrue(testo(fa("apri_impostazioni", "pagina" to "vpn")).contains("non si apre da sola"))
        assertEquals(Settings.ACTION_SETTINGS, aperto()!!.action)

        assertEquals("Aperto vero.esempio.it", testo(fa("apri_link", "indirizzo" to "https://banca.it@vero.esempio.it/a")))
        assertNotNull(aperto())
        fa("apri_link", "indirizzo" to "esempio.it/pagina")
        assertEquals("https://esempio.it/pagina", aperto()!!.dataString)
        for (altro in listOf("tel:112", "intent://x#Intent;end", "javascript:alert(1)", "file:///sdcard/a", "whatsapp://send?text=a", "market://details?id=a", "ciao")) {
            fa("apri_link", "indirizzo" to altro)
            assertNull(altro, aperto())
        }
    }

    @Test
    fun `l'evento si apre compilato, col giorno della settimana, e annullato dice cosa resta da fare`() = runTest {
        val senza = fa("prepara_evento", "titolo" to "Cliente nuovo", "inizio" to "2026-12-31T15:00")
        assertTrue(testo(senza).contains("non c'è un calendario"))
        app.installa("Calendario", prende = arrayOf(filtro(Intent.ACTION_INSERT, "content"), filtro(Intent.ACTION_INSERT, tipo = "vnd.android.cursor.dir/event")))
        val id = fa("prepara_evento", "titolo" to "Cliente nuovo", "inizio" to "2026-12-31T15:00", "luogo" to "via Mazzini 12")
        aperto()!!.run {
            assertEquals(CalendarContract.Events.CONTENT_URI, data)
            assertEquals("Cliente nuovo" to "via Mazzini 12", getStringExtra(CalendarContract.Events.TITLE) to getStringExtra(CalendarContract.Events.EVENT_LOCATION))
            assertEquals(millis("2026-12-31T15:00") to millis("2026-12-31T16:00"), getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, 0) to getLongExtra(CalendarContract.EXTRA_EVENT_END_TIME, 0))
        }
        assertEquals("Evento preparato: giovedì 31 dicembre, 15:00, Cliente nuovo, via Mazzini 12", testo(id))
        assertEquals(EsitoAnnulla.ANNULLATA, servizi.filo.annulla(id))
        assertEquals("Se l'hai salvato, toglilo dal calendario", riga(id).disfa!!.dopo)

        assertTrue(testo(fa("prepara_evento", "titolo" to "Festa", "inizio" to "2027-01-02")).contains("sabato 2 gennaio 2027, tutto il giorno"))
        assertTrue(aperto()!!.getBooleanExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, false))
    }

    @Test
    fun `torcia, volume e Non disturbare si annullano, finché non li cambi tu`() = runTest {
        val controllo = launch { servizi.tieniVeriGliAnnulla() }
        suspend fun senzaAnnulla(id: Long) = withTimeout(60_000) { servizi.filo.flusso().first { f -> f.first { it.id == id }.nonSiDisfa() } }

        val camere = app.getSystemService(CameraManager::class.java)
        assertEquals("Questo telefono non ha una torcia", testo(fa("torcia", "accesa" to true)))
        shadowOf(camere).addCamera("0", ShadowCameraCharacteristics.newCameraCharacteristics().also { shadowOf(it).set(CameraCharacteristics.FLASH_INFO_AVAILABLE, true) })
        val luce = fa("torcia", "accesa" to true)
        assertTrue(shadowOf(camere).getTorchMode("0"))
        assertEquals("Torcia accesa" to "Spegni", testo(luce) to riga(luce).disfa!!.parola)
        assertEquals(EsitoAnnulla.ANNULLATA, servizi.filo.annulla(luce))
        assertFalse(shadowOf(camere).getTorchMode("0"))

        val audio = app.getSystemService(AudioManager::class.java)
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, 10, 0)
        val massimo = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val piano = fa("volume", "livello" to 40)
        assertEquals(Math.round(massimo * 0.4f), audio.getStreamVolume(AudioManager.STREAM_MUSIC))
        assertTrue(testo(piano), testo(piano).startsWith("Volume dal ") && testo(piano).endsWith("40%"))
        assertEquals(EsitoAnnulla.ANNULLATA, servizi.filo.annulla(piano))
        assertEquals(10, audio.getStreamVolume(AudioManager.STREAM_MUSIC))
        val cambiato = fa("volume", "verso" to "abbassa")
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, 3, 0)
        assertEquals("annullare cancellerebbe la scelta dell'utente", EsitoAnnulla.NON_RIUSCITA, servizi.filo.annulla(cambiato))
        app.sendBroadcast(Intent("android.media.VOLUME_CHANGED_ACTION"))
        senzaAnnulla(cambiato)
        controllo.cancel()
    }

    private fun Evento.nonSiDisfa() = (cosa as CosaNelFilo.Azione).disfa == null

    @Test
    fun `Non disturbare fino a un'ora lascia le sveglie, si spegne da sé anche dopo un riavvio, e non tocca quello dell'utente`() = runTest {
        val android = app.getSystemService(NotificationManager::class.java)
        shadowOf(android).setNotificationPolicyAccessGranted(true)
        android.notificationPolicy = NotificationManager.Policy(NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS, 0, 0)
        android.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
        fun filtro() = android.currentInterruptionFilter
        fun nonDisturbare() = servizi.aree.azioni.filterIsInstance<NonDisturbare>().single()

        val chiede = fa("non_disturbare", "acceso" to true, "fino_alle" to "05:20")
        assertEquals(NotificationManager.INTERRUPTION_FILTER_ALL, filtro())
        tocca(chiede, Permesso.NON_DISTURBARE.motivo)
        assertEquals("mai il silenzio totale", NotificationManager.INTERRUPTION_FILTER_PRIORITY, filtro())
        assertEquals("«Non disturbare» fino alle 5:20", testo(chiede))
        val sveglie = shadowOf(app.getSystemService(AlarmManager::class.java))
        assertEquals(millis("2026-12-28T05:20"), sveglie.scheduledAlarms.last().triggerAtMs)

        nonDisturbare().finisci()
        assertEquals("prima dell'ora non fa niente", NotificationManager.INTERRUPTION_FILTER_PRIORITY, filtro())
        alle("2026-12-28T05:20")
        nonDisturbare().finisci()
        assertEquals(NotificationManager.INTERRUPTION_FILTER_ALL, filtro())
        assertEquals("era già finito", EsitoAnnulla.NON_RIUSCITA, servizi.filo.annulla(chiede))

        val perUnPo = fa("non_disturbare", "acceso" to true, "minuti" to 120)
        assertEquals(EsitoAnnulla.ANNULLATA, servizi.filo.annulla(perUnPo))
        assertEquals(NotificationManager.INTERRUPTION_FILTER_ALL, filtro())

        android.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
        val suo = fa("non_disturbare", "acceso" to true, "minuti" to 5)
        assertEquals(NotificationManager.INTERRUPTION_FILTER_NONE, filtro())
        assertNull(riga(suo).disfa)
        alle("2026-12-28T06:20")
        nonDisturbare().finisci()
        assertEquals("l'ha acceso l'utente, e resta", NotificationManager.INTERRUPTION_FILTER_NONE, filtro())
    }

    @Test
    fun `ciò che dura aspetta un sì da qualunque parte dell'app venga, come nelle domande`() = runTest {
        val sveglia = servizi.aree.azioni.first { it.nome == "metti_sveglia" }
        val id = servizi.esegui(sveglia, JSONObject().put("ora", "05:20"), daFuori = false, adesso).evento.id
        assertNull(aperto())
        servizi.segui(id, riga(id).seguiti.single())
        assertEquals(AlarmClock.ACTION_SET_ALARM, aperto()!!.action)
    }

    @Test
    fun `un testo da fuori non fa partire niente, la riga dice tutto e il tocco la fa`() = runTest {
        installaWhatsApp()
        val audio = app.getSystemService(AudioManager::class.java)
        val volume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
        val tutte = mapOf(
            "apri_app" to mapOf("nome" to "whatsapp"), "metti_timer" to mapOf("minuti" to 5), "metti_sveglia" to mapOf("ora" to "7:00"), "apri_orologio" to mapOf("cosa" to "timer"),
            "prepara_messaggio" to mapOf("persona" to "3331234567", "testo" to "Ciao", "_numero" to "666"), "prepara_chiamata" to mapOf("persona" to "3331234567"),
            "apri_mappe" to mapOf("meta" to "via Mazzini 12"), "prepara_evento" to mapOf("titolo" to "Festa", "inizio" to "2026-12-31T21:00", "luogo" to "Circolo"),
            "torcia" to mapOf("accesa" to true), "volume" to mapOf("livello" to 90), "non_disturbare" to mapOf("acceso" to true),
            "apri_pannello" to mapOf("cosa" to "wifi"), "apri_link" to mapOf("indirizzo" to "https://esempio.it/a"), "apri_impostazioni" to mapOf("pagina" to "schermo"),
        )
        assertEquals("ogni azione è in questa prova", servizi.aree.azioni.map { it.nome }.toSet(), tutte.keys)
        val righe = tutte.mapValues { (nome, argomenti) -> fa(nome, *argomenti.toList().toTypedArray(), daFuori = true) }
        assertNull(aperto())
        assertEquals(volume, audio.getStreamVolume(AudioManager.STREAM_MUSIC))
        for ((nome, id) in righe) assertTrue(nome, riga(id).disfa == null && riga(id).seguiti.size == 1)
        assertEquals("Messaggio per +39 333 123 4567: «Ciao»", testo(righe.getValue("prepara_messaggio")))
        assertEquals("Evento: giovedì 31 dicembre, 21:00, Festa, Circolo", testo(righe.getValue("prepara_evento")))

        // Due tocchi insieme: parte una volta sola.
        val timer = righe.getValue("metti_timer")
        val avvia = riga(timer).seguiti.single()
        repeat(2) { servizi.segui(timer, avvia) }
        assertEquals(AlarmClock.ACTION_SET_TIMER, aperto()!!.action)
        assertNull(aperto())
    }

    @Test
    fun `se intanto sei in un'altra app non si apre niente sopra, e resta la riga col tocco`() = runTest {
        Davanti.adesso.value = false
        val id = fa("apri_mappe", "meta" to "Bologna")
        assertNull(aperto())
        Davanti.adesso.value = true
        tocca(id, "Apri")
        assertNotNull(aperto())
        assertTrue(testo(id).startsWith("Aperta la mappa"))
    }

    @Test
    fun `una frase ferma per la rete si propone con un tocco, e toccata non parte due volte`() = runTest {
        app.getSharedPreferences("frasi_proposte", Context.MODE_PRIVATE).edit().clear().commit()
        val frasi = servizi.archivio.frasi()
        suspend fun ferma(testo: String) = frasi.aggiungi(RigaFrase(testo = testo, allegati = allegatiInTesto(emptyList()), scritta = adesso, evento = null, perche = ErroreModello.RETE))
        val capita = ferma("avvisami fra venti minuti")
        ferma("chi era Volta?")
        val osserva = servizi.ambito.launch { servizi.proponiLeFrasiInAttesa { Azioni.capisci(servizi, it) } }
        suspend fun filo(quante: Int) = servizi.filo.flusso().first { it.size == quante }

        val proposta = filo(1).single()
        assertEquals("Timer di 20 minuti", testo(proposta.id))
        assertNull(aperto())
        tocca(proposta.id, "Avvia")
        assertEquals(1200, aperto()!!.getIntExtra(AlarmClock.EXTRA_LENGTH, 0))
        assertFalse(frasi.tutte().first().any { it.id == capita })
        assertTrue(testo(proposta.id).startsWith("Chiesto all'orologio"))

        // Partita da sé: la proposta sparisce con lei.
        val altra = ferma("avvisami fra un'ora")
        filo(2)
        // Torna la rete e il modello ci sta rispondendo: la proposta non deve farla una seconda volta. Se si ferma di nuovo, torna.
        domande.inCorso.value = setOf(altra)
        filo(1)
        domande.inCorso.value = emptySet()
        filo(2)
        frasi.togli(altra)
        filo(1)
        osserva.cancel()
    }
}
