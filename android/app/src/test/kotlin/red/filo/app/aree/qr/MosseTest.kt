package red.filo.app.aree.qr

import android.app.Application
import android.content.ClipboardManager
import android.content.Intent
import android.net.wifi.WifiNetworkSuggestion
import android.os.PersistableBundle
import android.provider.CalendarContract
import android.provider.ContactsContract.Intents.Insert
import android.provider.Settings
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.AttivitaPrincipale
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.archivio.RigaCodice.Fatto

/** Da ciò che c'è scritto nel codice a ciò che la riga dice e il tocco apre. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class MosseTest {
    private val app = ApplicationProvider.getApplicationContext<Application>().conIDomini()
    private val ora = LocalDateTime.of(2026, 3, 1, 9, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    private val sguardo = Sguardo()
    private val mosse = Mosse(app, sguardo) { ora }

    private fun tocca(testo: String): Pair<Fatto?, Intent?> = runBlocking { mosse.di(testo).fai() } to shadowOf(app).nextStartedActivity
    private val appunti get() = app.getSystemService(ClipboardManager::class.java).primaryClip

    @Test
    fun `ogni contenuto dice la sua azione, e il tocco apre quella e niente altro`() {
        app.leAppDiTutti()
        val contatto = "BEGIN:VCARD\nVERSION:3.0\nN:Rossi;Mario\nFN:Mario Rossi\nTEL:+39061234567\nEMAIL:mario@esempio.it\nEND:VCARD"
        val evento = "BEGIN:VEVENT\nSUMMARY:Concerto\nDTSTART:20260314T210000\nEND:VEVENT"
        val casi = listOf(
            Triple("https://menu.ristorante.it/tavolo/12?a=1", "Apri menu.ristorante.it", "https://menu.ristorante.it/tavolo/12?a=1"),
            Triple("www.ristorante.it/menu", "Apri ristorante.it", "https://www.ristorante.it/menu"),
            Triple(contatto, "Aggiungi Mario Rossi ai contatti", null),
            Triple("tel:061234567", "Chiama 061234567", "tel:061234567"),
            Triple("smsto:061234567:Ciao", "Scrivi a 061234567", "smsto:061234567"),
            Triple("mailto:info@esempio.it?subject=Ciao", "Scrivi a info@esempio.it", "mailto:info@esempio.it"),
            Triple(evento, "Metti in calendario: Concerto, 14 marzo 21:00", "content://com.android.calendar/events"),
            Triple("geo:41.9,12.5?q=Colosseo", "Apri nelle mappe: Colosseo", "geo:41.9,12.5?q=41.9%2C12.5(Colosseo)"),
            Triple("geo:45.4642,9.19;u=35?q=Duomo%20di%20Milano", "Apri nelle mappe: Duomo di Milano", "geo:45.4642,9.19?q=45.4642%2C9.19(Duomo%20di%20Milano)"),
            // Senza coordinate è un indirizzo da cercare: il punto zero è in mezzo al mare.
            Triple("geo:0,0?q=Via Roma 12, Milano", "Apri nelle mappe: Via Roma 12, Milano", "geo:0,0?q=Via%20Roma%2012%2C%20Milano"),
            Triple("satispay://pay?id=1", "QR di pagamento · Apri Satispay", "satispay://pay?id=1"),
            Triple("market://details?id=it.esempio.app", "Apri il negozio: it.esempio.app", "market://details?id=it.esempio.app"),
            Triple("otpauth://totp/Banca?secret=ABC", "Codice per l'app degli accessi", "otpauth://totp/Banca?secret=ABC"),
        )
        for ((testo, frase, dati) in casi) {
            assertEquals(frase, mosse.di(testo).frase)
            val (fatto, partito) = tocca(testo)
            assertTrue("$frase: $fatto", fatto == Fatto.APERTO || fatto == Fatto.PREPARATO)
            assertEquals(frase, dati, partito?.dataString)
            assertNull("una cosa sola", shadowOf(app).nextStartedActivity)
        }
        assertEquals("nessuno chiama da sé", Intent.ACTION_DIAL, tocca("tel:061234567").second?.action)
        assertEquals("il pagamento lo apre la sua app", "com.satispay.customer", tocca("satispay://pay?id=1").second?.`package`)
        val scheda = tocca(contatto).second!!
        assertEquals(listOf("Mario Rossi", "+39061234567", "mario@esempio.it"), listOf(Insert.NAME, Insert.PHONE, Insert.EMAIL).map(scheda::getStringExtra))
        assertEquals(LocalDateTime.of(2026, 3, 14, 21, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), tocca(evento).second!!.getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, 0))
    }

    @Test
    fun `un evento di un altro Paese finisce in calendario all'ora giusta, e se non la so dire lo dico`() {
        app.leAppDiTutti()
        val prima = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"))
        try {
            fun evento(dove: String) = "BEGIN:VEVENT\nSUMMARY:Riunione\nDTSTART;TZID=$dove:20260614T150000\nDTEND;TZID=$dove:20260614T160000\nEND:VEVENT"
            // L'ultimo è il nome che allo stesso posto dà Windows.
            for (dove in listOf("America/New_York", "\"/esempio.org/America/New_York\"", "Eastern Standard Time")) {
                assertEquals(dove, "Metti in calendario: Riunione, 14 giugno 21:00", mosse.di(evento(dove)).frase)
                val scheda = tocca(evento(dove)).second!!
                val inizio = ZonedDateTime.of(2026, 6, 14, 21, 0, 0, 0, ZoneId.of("Europe/Rome")).toInstant().toEpochMilli()
                assertEquals(dove, listOf(inizio, inizio + 3_600_000), listOf(CalendarContract.EXTRA_EVENT_BEGIN_TIME, CalendarContract.EXTRA_EVENT_END_TIME).map { scheda.getLongExtra(it, 0) })
            }
            assertEquals("Metti in calendario: Riunione, 14 giugno 15:00 · ora di Sede, non so convertirla", mosse.di(evento("Sede")).frase)
        } finally {
            TimeZone.setDefault(prima)
        }
    }

    @Test
    fun `un'email per più persone va a tutte, e di un contatto si salva tutto ciò che si legge`() {
        app.leAppDiTutti()
        val posta = "mailto:info@esempio.it,prenota@esempio.it?cc=capo@esempio.it"
        assertEquals("Scrivi a info@esempio.it e ad altri 2", mosse.di(posta).frase)
        assertTrue("chi è in copia si legge", "In copia: capo@esempio.it" in mosse.di(posta).intero)
        val scritta = tocca(posta).second!!
        assertEquals(listOf("info@esempio.it", "prenota@esempio.it") to listOf("capo@esempio.it"), scritta.getStringArrayExtra(Intent.EXTRA_EMAIL)?.toList() to scritta.getStringArrayExtra(Intent.EXTRA_CC)?.toList())

        val scheda = tocca("BEGIN:VCARD\nVERSION:3.0\nFN:Bar Roma\nTEL:061111\nTEL:062222\nTEL:063333\nTEL:064444\nURL:https://barroma.it\nEND:VCARD").second!!
        val righe = scheda.getParcelableArrayListExtra<ContentValues>(Insert.DATA).orEmpty().flatMap { r -> r.keySet().map { r.getAsString(it) } }
        assertEquals("061111", scheda.getStringExtra(Insert.PHONE))
        assertTrue("$righe", "064444" in righe && "https://barroma.it" in righe)
    }

    @Test
    fun `ciò che non si riconosce, o che sarebbe un comando, si copia e non si esegue`() {
        app.leAppDiTutti()
        val strani = listOf("MX-20418-B", "intent://x#Intent;scheme=tel;end", "javascript:alert(1)", "content://contacts/1", "file:///sdcard/a", "tel:*%2306%23", "tel:**21*061234567#", "TEL:*#06#")
        for (testo in strani) {
            val (fatto, partito) = tocca(testo)
            assertEquals(testo, Fatto.COPIATO to null, fatto to partito)
            assertEquals(testo, appunti?.getItemAt(0)?.text?.toString())
        }
        assertEquals("Copia MX-20418-B", mosse.di("MX-20418-B").frase)
        assertEquals("i segni che girano la scrittura non si vedono", "Copia offerta gpj.exe", mosse.di("offerta\u202E gpj.exe").frase)
        assertTrue("un testo lungo si vede tagliato", mosse.di("a".repeat(3000)).run { frase.endsWith("…") && intero.length == 3000 })
    }

    @Test
    fun `dove nessuna app sa farlo la riga lo dice, e il tocco copia`() {
        for (testo in listOf("tel:061234567", "geo:41.9,12.5", "bitcoin:abc", "BCD\n002\n1\nSCT\n\nMario\nIT60X")) {
            assertTrue(testo, mosse.di(testo).frase.startsWith("Nessuna app sul telefono apre "))
            assertEquals(testo, Fatto.COPIATO to null, tocca(testo))
        }
        assertEquals("Apri bit.ly · indirizzo accorciato, non si vede dove porta · nessuna app lo apre: tocca per copiarlo", mosse.di("https://bit.ly/3x").frase)
    }

    @Test
    fun `l'indirizzo vero sta in evidenza, e un inganno si legge prima del tocco`() {
        app.leAppDiTutti()
        val casi = listOf(
            Triple("https://poste.it.verifica-pagamenti.com/login", "verifica-pagamenti.com", "Apri poste.it.verifica-pagamenti.com"),
            Triple("https://bit.ly/3x", "bit.ly", "Apri bit.ly · indirizzo accorciato, non si vede dove porta"),
            Triple("https://p\u0430ypal.com/", "p\u0430ypal.com", "Attenzione: p\u0430ypal.com usa lettere che ne imitano altre"),
            Triple("https://xn--pypal-4ve.com/", "p\u0430ypal.com", "Attenzione: p\u0430ypal.com usa lettere che ne imitano altre"),
            Triple("https://paypa1.com/", "paypa1.com", "Attenzione: paypa1.com usa lettere che ne imitano altre"),
            Triple("https://sito.it/app.apk", "sito.it", "Attenzione: sito.it vuole installare un'app"),
            Triple("https://sito.it/scarica?file=gioco.APK", "sito.it", "Attenzione: sito.it vuole installare un'app"),
            Triple("https://www.paypal.com@altro.net/x", "altro.net", "Attenzione: sembra www.paypal.com ma porta a altro.net"),
            Triple("http://203.0.113.9/pay", "203.0.113.9", "Attenzione: 203.0.113.9 è un indirizzo di soli numeri, non si vede di chi è"),
            Triple("https://www.google.com/url?q=https://altro.net/x", "altro.net", "Apri google.com · ti porta a altro.net"),
            Triple("http://comune.esempio.it/", "esempio.it", "Apri comune.esempio.it · non è protetto: altri possono leggere ciò che scrivi lì"),
            // Quelli buoni restano senza avvisi: un allarme per tutti non lo legge più nessuno.
            Triple("https://www.paypal.com/", "paypal.com", "Apri paypal.com"),
            Triple("https://münchen.de/", "münchen.de", "Apri münchen.de"),
            Triple("https://пример.рф/", "пример.рф", "Apri пример.рф"),
            Triple("http://192.168.1.1/", "192.168.1.1", "Apri 192.168.1.1"),
            Triple("https://ristorante.it./menu", "ristorante.it", "Apri ristorante.it"),
            Triple("www.ristorante.it.", "ristorante.it", "Apri ristorante.it"),
        )
        for ((testo, evidenza, frase) in casi) mosse.di(testo).let { assertEquals(frase to evidenza, it.frase to it.evidenza) }
        val lungo = mosse.di("https://" + "a.".repeat(60) + "verifica-pagamenti.com/")
        assertTrue("si taglia davanti, mai il dominio: ${lungo.frase}", lungo.frase.endsWith("verifica-pagamenti.com") && "…" in lungo.frase)
        assertTrue("la forma tecnica è in testa al menu", "xn--" in mosse.di("https://p\u0430ypal.com/").intero)
    }

    @Test
    fun `gli stessi indirizzi hanno lo stesso giudizio che sul PC`() {
        app.leAppDiTutti()
        val casi = JSONObject(javaClass.classLoader!!.getResource("indirizzi.json")!!.readText())
        fun lista(quale: String) = casi.getJSONArray(quale).let { l -> List(l.length(), l::getString) }
        fun frase(url: String) = mosse.di(url).frase
        val sbagliati = lista("imitano").filter { frase("https://$it/accedi") != "Attenzione: $it usa lettere che ne imitano altre" } +
            lista("sinceri").filter { frase("https://$it/") != "Apri $it" } +
            lista("nascosti").filter { "indirizzo accorciato, non si vede dove porta" !in frase(it) } +
            // Il nome della banca scritto da chi ha fatto il codice non finisce mai nella riga.
            lista("qualunque").filter { "ti porta a" in frase(it) || mosse.di(it).evidenza.orEmpty().contains("poste") }
        assertEquals(emptyList<String>(), sbagliati)
        val rimandi = casi.getJSONObject("rimandi")
        for (url in rimandi.keys()) {
            val meta = rimandi.getString(url)
            assertTrue("$url: ${frase(url)}", frase(url).endsWith("ti porta a $meta"))
            assertEquals(url, meta, mosse.di(url).evidenza)
        }
    }

    @Test
    fun `un indirizzo scritto a metà si apre se lo è davvero, e una sigla coi punti si copia`() {
        app.leAppDiTutti()
        for (nome in listOf("menu.ristorante.it", "menu.ristorante.fr", "menu.ristorante.info")) assertEquals("Apri $nome", mosse.di(nome).frase)
        for (sigla in listOf("SN.1234.AB", "12.345.AB", "v1.0.beta", "Rossi.Mario")) assertEquals("Copia $sigla", mosse.di(sigla).frase)
        val conSpazi = mosse.di("https://menu.ristorante.it/menu del giorno.pdf")
        assertEquals("Apri menu.ristorante.it" to "ristorante.it", conSpazi.frase to conSpazi.evidenza)
    }

    @Test
    fun `in testa al menu non si vedono segni che girano la scrittura, e la copia resta quella vera`() {
        val sporchi = listOf("IBAN \u202E0987654321TI", "BEGIN:VCARD\nVERSION:3.0\nFN:Mario Rossi\nTEL:061234567\nNOTE:chiama il \u202E7654321 60\nEND:VCARD", "SMSTO:06123:ciao\u200B\u2066 bello")
        for (testo in sporchi) assertTrue(testo, mosse.di(testo).intero.none { Character.getType(it) == Character.FORMAT.toInt() })
        assertEquals(sporchi[0], mosse.di(sporchi[0]).copia)
    }

    @Test
    fun `giorni e ore si scrivono come nel resto di Filo`() {
        app.leAppDiTutti()
        assertEquals("Metti in calendario: Colazione, 14 marzo 9:05", mosse.di("BEGIN:VEVENT\nSUMMARY:Colazione\nDTSTART:20260314T090500\nEND:VEVENT").frase)
        assertEquals("Mercoledì 11 marzo", giornoInParole("2026-03-11", LocalDate.of(2026, 3, 20)))
    }

    @Test
    @Config(sdk = [34])
    fun `il Wi-Fi lo chiede Android, e dove non può la password è già copiata`() {
        val finestra = Robolectric.buildActivity(AttivitaPrincipale::class.java).setup().get()
        val rete = "WIFI:T:WPA;S:Bar Roma;P:benvenuti2026;;"
        assertEquals("Collegati al Wi-Fi Bar Roma", mosse.di(rete).frase)
        assertFalse("la password non sta nella riga", "benvenuti" in mosse.di(rete).frase)

        assertEquals("senza una finestra si passa a mano", Fatto.PREPARATO, tocca(rete).first)
        assertEquals("benvenuti2026", appunti?.getItemAt(0)?.text?.toString())
        val segreta: PersistableBundle? = appunti?.description?.extras
        assertTrue("Android non la mostra nell'anteprima", segreta?.getBoolean("android.content.extra.IS_SENSITIVE") == true)

        sguardo.onActivityResumed(finestra)
        assertEquals(Fatto.PREPARATO, runBlocking { mosse.di(rete).fai() })
        val chiesta = shadowOf(finestra).nextStartedActivity
        assertEquals(Settings.ACTION_WIFI_ADD_NETWORKS, chiesta.action)
        val suggerita = chiesta.getParcelableArrayListExtra(Settings.EXTRA_WIFI_NETWORK_LIST, WifiNetworkSuggestion::class.java)!!.single()
        assertEquals("Bar Roma" to "benvenuti2026", suggerita.ssid to suggerita.passphrase)
    }

    @Test
    fun `di una rete si tiene il nome, di un segreto niente`() {
        val tenuta = daTenere("WIFI:T:WPA;S:Bar \\;Roma;P:benvenuti2026;;")!!
        assertFalse("benvenuti" in tenuta)
        assertEquals("Collegati al Wi-Fi Bar ;Roma", mosse.di(tenuta).frase)
        assertNull(daTenere("otpauth://totp/Banca?secret=ABC"))
        assertNull("il segreto non si copia né si condivide", mosse.di("otpauth://totp/Banca?secret=ABC").copia)
    }
}
