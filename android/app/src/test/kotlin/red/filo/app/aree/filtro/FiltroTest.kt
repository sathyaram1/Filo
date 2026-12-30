package red.filo.app.aree.filtro

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Process
import android.service.notification.NotificationListenerService.REASON_CLICK
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowNetworkCapabilities
import red.filo.app.FiloApp
import red.filo.app.comune.archivio.RigaFonte.Genere
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Giudizio
import red.filo.app.comune.archivio.RigaNotifica.Riservata
import red.filo.app.comune.archivio.improntaDellaChiave
import red.filo.app.comune.contratti.Arrivo
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAzione
import red.filo.app.comune.contratti.Messaggio
import red.filo.app.comune.contratti.Modello
import red.filo.app.comune.contratti.Permesso
import red.filo.app.comune.contratti.Pezzo
import red.filo.app.comune.contratti.Richiesta
import red.filo.app.comune.contratti.StatoPermesso
import red.filo.app.comune.segui
import red.filo.app.finti.AreaDelRegistro
import red.filo.app.finti.FiloFinto
import red.filo.app.finti.ModelloFinto
import red.filo.app.finti.ServiziFinti
import red.filo.app.finti.TendinaFinta

/** La regola del suono, provata su notifiche come le costruisce Android: cosa resta nella tendina, cosa suona, cosa esce. Persone e testi sono inventati. */
@RunWith(AndroidJUnit4::class)
class FiltroTest {
    private val app = ApplicationProvider.getApplicationContext<FiloApp>()
    private val avvisi = app.getSystemService(NotificationManager::class.java)
    private val reti = app.getSystemService(ConnectivityManager::class.java)

    /** Risponde come dice [giudizio] a ogni testo; [guasto]: cosa succede invece. */
    private class Giudicante : Modello {
        val uscito = java.util.concurrent.CopyOnWriteArrayList<String>()
        @Volatile var guasto: ErroreModello? = null
        @Volatile var tace = false
        val rumore = setOf("ahah", "sconti", "buongiorno")
        override fun chiedi(richiesta: Richiesta): Flow<Pezzo> = flow {
            val testo = (richiesta.messaggi.single() as Messaggio.DellUtente).testo
            uscito += testo
            if (tace) kotlinx.coroutines.awaitCancellation()
            guasto?.let { return@flow emit(Pezzo.Errore(it)) }
            for (riga in testo.lines().filter { it.startsWith("{") }.map(::JSONObject)) {
                val inutile = rumore.any { it in riga.getString("testo").lowercase() }
                emit(Pezzo.Testo("""{"n":${riga.getInt("n")},"esito":"${if (inutile) "da_parte" else "suona"}","aspetta":${!inutile},"rumore":$inutile,"frase":"in breve","perche":"${if (inutile) "sono solo saluti" else "ti fanno una domanda"}"}""" + "\n"))
            }
            emit(Pezzo.Fine(ModelloFinto.CONSUMO))
        }
    }

    private val modello = Giudicante()
    private val area = AreaDelRegistro()
    private val servizi = ServiziFinti(app, listOf(area, Filtro), modello = modello).also { it.permessi.stati[Permesso.AVVISI] = StatoPermesso.DATO }
    private val filo = servizi.filo as FiloFinto
    private val tendina = TendinaFinta()
    private val motore = nuovo()
    private var ora = System.currentTimeMillis()

    private fun nuovo() = Motore(servizi, tempi = Tempi(raccolta = 20, attesa = 1_500, insieme = 20, limite = 1_500))

    private fun rete(c: Boolean) = shadowOf(reti).setNetworkCapabilities(reti.activeNetwork, ShadowNetworkCapabilities.newInstance().also { if (c) shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) })

    @Before
    fun prepara() {
        rete(true)
        servizi.impostazioni.scrivi(Filtro.ACCESO, true)
        motore.avvia()
        finche("acceso") { motore.riguarda("") }
    }

    @After
    fun chiudi() = servizi.chiudi()

    private fun finche(cosa: String, vero: () -> Boolean) {
        val fine = System.currentTimeMillis() + 10_000
        while (!vero()) { check(System.currentTimeMillis() < fine) { "mai successo: $cosa" }; Thread.sleep(10) }
    }

    private class Mandata(val riga: RigaNotifica, val sbn: StatusBarNotification, val tolta: Boolean)

    private fun manda(testo: String, chat: String? = "Calcetto", chi: String? = "Marco Finto", disturba: Boolean = true, nome: String = "Chat", categoria: String? = null, riservata: Riservata? = null, coperta: Boolean = false, a: Motore = motore): Mandata = runBlocking {
        ora += 60_000
        val n = NotificationCompat.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(chat ?: chi).setContentText(testo).setCategory(categoria)
            .setContentIntent(PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE)).build()
        val sbn = StatusBarNotification("finta.$nome", "finta.$nome", ora.toInt(), null, 10_001, 1, 0, n, Process.myUserHandle(), ora)
        tendina.dentro += sbn
        val riga = RigaNotifica(
            chiave = improntaDellaChiave(sbn.key), pacchetto = "finta.$nome", app = nome, canale = "Messaggi", conversazione = chat, mittente = chi, titolo = null, testo = testo.takeIf { riservata == null },
            coperta = riservata != null, riservata = riservata, quando = ora, giorno = LocalDate.now().toString(), suonata = disturba,
        )
        val arrivo = Arrivo(sbn, listOf(riga), disturba, coperta, tendina)
        val tolta = a.subito(arrivo)
        val scritta = riga.copy(id = servizi.archivio.notifiche().aggiungi(riga))
        a.registrata(arrivo, listOf(scritta), tolta)
        Mandata(scritta, sbn, tolta)
    }

    private fun Mandata.adesso() = runBlocking { servizi.archivio.notifiche().leggi(riga.id)!! }
    private fun Mandata.esito(): Esito { finche("un esito per ${riga.testo}") { adesso().esito != null }; return adesso().esito!! }
    /** Il canale su cui sta la copia, o nullo se non c'è. */
    private fun Mandata.copia() = avvisi.activeNotifications.find { it.tag == "filtro:${riga.chiave}" }?.notification?.channelId
    private fun Mandata.suona() = finche("la copia suona: ${riga.testo}") { copia() == Copie.SUONA }
    private fun regole(prova: (List<red.filo.app.comune.archivio.RigaFonte>) -> Boolean) { finche("regole") { runBlocking { prova(motore.fonti.tutte()) } }; Thread.sleep(150) }
    private fun zittisci() { manda("ahah").let { assertFalse("la prima di ogni fonte suona", it.tolta) }; regole { f -> f.any { it.zittitaIl != null } } }
    private fun azioni() = filo.cose.filterIsInstance<CosaNelFilo.Azione>()

    @Test
    fun `la prima di una fonte suona sempre, poi il rumore va da parte e ciò che conta suona`() {
        val prima = manda("ahah")
        assertFalse(prima.tolta)
        assertEquals("il suono c'è stato, e si dice", Esito.SUONA, prima.esito())
        regole { f -> f.any { it.zittitaIl != null } }
        assertEquals(listOf("Ho tolto il suono a Calcetto"), azioni().map { it.testo })

        val seconda = manda("ahah ancora")
        assertTrue(seconda.tolta)
        assertEquals(listOf(seconda.sbn.key), tendina.tolte)
        assertEquals(Esito.DA_PARTE, seconda.esito())
        finche("via dalla tendina") { seconda.copia() == null }
        assertEquals("sono solo saluti", seconda.adesso().perche)

        val conta = manda("Nina ci sei giovedì?")
        assertTrue(conta.tolta)
        conta.suona()
        assertEquals(Esito.SUONA, conta.esito())
        assertFalse("un'altra chat della stessa app è una fonte nuova", manda("ahah", chat = "Famiglia").tolta)
    }

    @Test
    fun `se non può giudicare suona, e poi il telefono fa da sé finché non torna`() {
        for (guasto in listOf(ErroreModello.CREDITI, ErroreModello.TETTO, ErroreModello.RETE)) {
            modello.guasto = null
            if (runBlocking { motore.fonti.tutte() }.isEmpty()) zittisci()
            else { manda("ahah"); finche("di nuovo al lavoro") { motore.fermo.value == null } }
            modello.guasto = guasto
            manda("ahah $guasto").suona()
            finche("fermo") { motore.fermo.value == guasto.frase }
            assertFalse("$guasto: la dopo non si tocca", manda("ahah").tolta)
        }
    }

    @Test
    fun `un modello che non risponde non tiene muto nessuno, e senza rete non si tocca niente`() {
        zittisci()
        rete(false)
        assertFalse("senza rete", manda("ahah").tolta)
        rete(true)
        modello.tace = true
        val m = manda("Nina rispondi?")
        assertTrue(m.tolta)
        assertEquals(Copie.MUTO, m.copia())
        m.suona()
        assertEquals(Esito.SUONA, m.esito())
        assertFalse(manda("ahah").tolta)
    }

    @Test
    fun `chiuso da Android a metà di un giudizio, alla ripartenza suona ciò che aspettava`() {
        zittisci()
        modello.tace = true
        val m = manda("Nina rispondi?")
        assertEquals(Copie.MUTO, m.copia())
        // Un altro motore sulla stessa tendina: di quello di prima non resta la memoria.
        nuovo().avvia()
        m.suona()
    }

    @Test
    fun `ciò che passa sempre non si ferma e non esce, nemmeno da una fonte zittita`() {
        zittisci()
        val prima = modello.uscito.size
        for (categoria in listOf(Notification.CATEGORY_CALL, Notification.CATEGORY_ALARM, Notification.CATEGORY_NAVIGATION, Notification.CATEGORY_REMINDER)) assertFalse(categoria, manda("ahah", categoria = categoria).tolta)
        assertFalse("banca", manda("ahah", riservata = Riservata.BANCA).tolta)
        Thread.sleep(200)
        assertEquals("niente è uscito", prima, modello.uscito.size)
    }

    @Test
    fun `chi suona sempre suona anche nel rumore, e se aspetta una risposta si sa`() {
        zittisci()
        runBlocking { motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, "Lia"), Come.SUONA_SEMPRE) }
        regole { f -> f.size == 2 }
        for ((testo, aspetta) in listOf("ahah" to false, "Nina ci sei giovedì?" to true)) {
            val m = manda(testo, chi = "Lia Inventata")
            assertFalse("in un gruppo zittito", m.tolta)
            finche("il giudizio su «$testo»") { m.adesso().aspetta == aspetta }
            assertEquals(Esito.SUONA to "hai detto che Lia suona sempre", m.adesso().let { it.esito to it.perche })
        }
    }

    @Test
    fun `spento non manda e non tocca niente, e ciò che era fermo suona`() {
        zittisci()
        modello.tace = true
        val m = manda("Nina?")
        servizi.impostazioni.scrivi(Filtro.ACCESO, false)
        m.suona()
        finche("spento") { !motore.riguarda("") }
        val prima = modello.uscito.size
        assertFalse(manda("ahah").tolta)
        assertEquals(prima, modello.uscito.size)
    }

    /** Uno che raccoglie abbastanza a lungo da poterci ripensare mentre le notifiche aspettano. */
    private fun conCalma() = Motore(servizi, tempi = Tempi(raccolta = 1_000, attesa = 8_000, insieme = 1_000, limite = 1_500)).also { m -> m.avvia(); finche("acceso anche lui") { m.riguarda("") } }

    @Test
    fun `ciò che si dice mentre una notifica aspetta il suo turno vale anche per lei`() = runBlocking {
        zittisci()
        val calmo = conCalma()
        val ferma = manda("Nina hai firmato?", a = calmo)
        assertEquals(Copie.MUTO, ferma.copia())
        manda("il fascicolo è pronto", chat = null, chi = "Bianchi Finto", nome = "Posta", a = calmo)
        val tolta = manda("ho perso le chiavi", chat = "Vicini", a = calmo)
        manda("ci vediamo lunedì", chat = "Lavoro", a = calmo)
        motore.fonti.cambia(Fonte(Genere.CHAT, "finta.Chat", "Chat", "Calcetto"), Come.NON_FUORI)
        motore.fonti.cambia(Fonte(Genere.PERSONA, "", null, "Bianchi"), Come.NON_FUORI)
        servizi.archivio.notifiche().nascondi(listOf(tolta.riga.id), true)
        ferma.suona()
        assertEquals(Esito.SUONA, ferma.esito())
        assertEquals("il testo di Calcetto non lo mando fuori, quindi suona sempre", ferma.adesso().perche)
        finche("quella rimasta esce") { modello.uscito.any { "lunedì" in it } }
        assertTrue("${modello.uscito}", modello.uscito.none { u -> listOf("firmato", "fascicolo", "chiavi").any { it in u } })
    }

    @Test
    fun `spento mentre delle notifiche aspettano il loro turno, non ne esce nessuna`() {
        zittisci()
        val calmo = conCalma()
        val prima = modello.uscito.size
        val ferma = manda("Nina hai firmato?", a = calmo)
        manda("il fascicolo è pronto", chat = null, chi = "Bianchi Finto", nome = "Posta", a = calmo)
        servizi.impostazioni.scrivi(Filtro.ACCESO, false)
        ferma.suona()
        Thread.sleep(2_000)
        assertEquals("${modello.uscito}", prima, modello.uscito.size)
    }

    @Test
    fun `ciò che l'utente nasconde sulla schermata di blocco resta nascosto nella copia, anche quando suona`() {
        zittisci()
        fun Mandata.visibile() = avvisi.activeNotifications.single { it.tag == "filtro:${riga.chiave}" }.notification.visibility
        modello.tace = true
        val m = manda("Nina rispondi?", coperta = true)
        assertEquals(Notification.VISIBILITY_SECRET, m.visibile())
        m.suona()
        assertEquals(Notification.VISIBILITY_SECRET, m.visibile())
    }

    @Test
    fun `una correzione vale dalla notifica dopo, batte il giudizio e si annulla`() = runBlocking<Unit> {
        zittisci()
        val riga = manda("ahah").riga
        val azione = Filtro.azioni(servizi).first { it.nome == FiltroFonte.NOME }
        suspend fun di(vararg cosa: Pair<String, String>) = azione.esegui(JSONObject(cosa.toMap()))

        val regola = di("fonte" to "calceto", "come" to "solo_se", "condizione" to "parlano di te") as EsitoAzione.Fatta
        assertTrue(regola.frase, regola.frase.startsWith("Calcetto suona solo se parlano di te. Scrivimi come ti chiami"))
        regole { f -> f.any { it.parole != null } }
        manda("Nina ci sei?").suona()
        assertTrue("la regola arriva a chi giudica", "suona solo se parlano di te" in modello.uscito.last())
        assertTrue(azione.annulla(regola.ricevuta!!))
        regole { f -> f.none { it.parole != null } && f.any { it.zittitaIl != null } }

        // Dal menu: suona sempre, senza più chiedere al modello.
        motore.giudicata(riga.copy(giudizio = Giudizio.DOVEVA_SUONARE)).let { assertEquals("Calcetto torna a suonare", (it!!.cosa as CosaNelFilo.Azione).testo) }
        regole { f -> f.none { it.zittitaIl != null } }
        assertFalse(manda("ahah").tolta)
        Thread.sleep(400)
        assertTrue("rimessa da lui, da sé non la zittisce più", motore.fonti.tutte().none { it.zittitaIl != null })

        // Zitta davvero: nemmeno il modello la legge.
        di("fonte" to "Calcetto", "come" to "zitta")
        regole { f -> f.any { it.regola == red.filo.app.comune.archivio.RigaFonte.Regola.MAI } }
        val prima = modello.uscito.size
        val zitta = manda("Nina?")
        assertEquals(Esito.SENZA_SUONO, zitta.esito())
        assertEquals(Copie.MUTO, zitta.copia())
        assertEquals(prima, modello.uscito.size)

        val scaduta = di("fonte" to "Calcetto", "come" to "zitta", "fino_a" to "2020-01-01")
        assertTrue("$scaduta", scaduta is EsitoAzione.NonRiuscita)
        assertTrue("zittire un nome mai visto no", di("fonte" to "Nessuno Mai", "come" to "zitta") is EsitoAzione.NonRiuscita)
    }

    @Test
    fun `chi non va mandato fuori resta sul telefono anche chiedendo perché, e solo un tocco gli toglie il freno`() = runBlocking {
        zittisci()
        manda("Nina hai firmato?", chat = null, chi = "Bianchi Finto").esito()
        val perche = servizi.aree.azioni.first { it.nome == FiltroPerche.NOME }
        suspend fun chiesto(chi: String?) = perche.esegui(JSONObject().put("fonte", chi)) as EsitoAzione.Fatta
        assertFalse("a filtro acceso lo racconta Filo", chiesto("Bianchi").soloQui || chiesto(null).soloQui)

        val azione = servizi.aree.azioni.first { it.nome == FiltroFonte.NOME }
        azione.esegui(JSONObject(mapOf("fonte" to "Bianchi", "come" to "non_mandare_fuori")))
        chiesto("Bianchi").let { assertTrue(it.frase, it.soloQui && it.frase.startsWith("Bianchi Finto, ")) }
        motore.fonti.cambia(Fonte(Genere.APP, "finta.Chat", "Chat", "Chat"), Come.NON_FUORI)
        assertTrue("nemmeno il nome di una chat zittita", chiesto(null).soloQui)

        val fuori = red.filo.app.comune.archivio.RigaFonte.Regola.FUORI
        suspend fun regola() = motore.fonti.tutte().first { it.nome == "Bianchi Finto" }.regola
        for (come in listOf(mapOf("come" to "normale"), mapOf("come" to "non_mandare_fuori", "fino_a" to "${LocalDate.now()}"))) {
            val esito = azione.esegui(JSONObject(come + ("fonte" to "Bianchi"))) as EsitoAzione.NonRiuscita
            assertTrue(esito.frase, esito.aspetta && "Finto" !in esito.frase)
            assertEquals(fuori, regola())
        }
        val chiede = azione.esegui(JSONObject(mapOf("fonte" to "Bianchi", "come" to "suona_sempre"))) as EsitoAzione.NonRiuscita
        assertTrue(azione.esegui(JSONObject(chiede.seguiti.single().argomenti)) is EsitoAzione.Fatta)
        assertEquals(red.filo.app.comune.archivio.RigaFonte.Regola.SEMPRE, regola())
    }

    @Test
    fun `due fonti nello stesso giorno stanno in una riga, e «Rimetti» rimette`() = runBlocking {
        zittisci()
        val riga = filo.eventi.single { (it.cosa as? CosaNelFilo.Azione)?.testo == "Ho tolto il suono a Calcetto" }
        manda("sconti", chat = null, chi = null, nome = "Supermercato")
        regole { f -> f.count { it.zittitaIl != null } == 2 }
        finche("una riga sola") { azioni().map { it.testo } == listOf("Ho tolto il suono a Calcetto e Messaggi di Supermercato") }
        val una = motore.fonti.diUna(motore.fonti.tutte().first { it.nome == "Calcetto" })
        servizi.filo.aggiorna(riga.id, una)
        servizi.segui(riga.id, una.seguiti.first())
        assertEquals("Calcetto torna a suonare", (servizi.filo.leggi(riga.id)!!.cosa as CosaNelFilo.Azione).testo)
        regole { f -> f.count { it.zittitaIl != null } == 1 }
        assertFalse(manda("ahah").tolta)
    }

    @Test
    fun `la copia aperta dall'utente chiude quella vera, e non suona più`() {
        zittisci()
        modello.tace = true
        val m = manda("Nina?")
        val copia = avvisi.activeNotifications.single { it.tag == "filtro:${m.riga.chiave}" }
        assertEquals(m.riga.chiave, motore.sparita(copia, REASON_CLICK))
        avvisi.cancel(copia.tag, copia.id)
        assertEquals(Esito.SUONA, m.esito())
        assertNull(m.copia())
    }

    @Test
    fun `una risposta che dà due volte lo stesso posto o ne inventa uno non vale`() {
        fun riga(n: Int, esito: String, aspetta: Boolean = false) = """{"n":$n,"esito":"$esito","aspetta":$aspetta,"rumore":false,"frase":"f","perche":"p"}"""
        val letti = leggiVerdetti(listOf(riga(1, "suona"), riga(1, "da_parte"), riga(2, "da_parte", aspetta = true), riga(9, "da_parte"), "{\"n\":3,\"esito\":", riga(4, "boh")).joinToString("\n"), 4)
        assertEquals("chi aspetta una risposta non va mai da parte", mapOf(1 to Esito.SENZA_SUONO), letti.mapValues { it.value.esito })
    }

    @Test
    fun `senza il sì di chi usa il telefono non esce niente, e il sì viene solo dopo la frase`() = runBlocking {
        servizi.impostazioni.scrivi(Filtro.ACCESO, false)
        val azione = servizi.aree.azioni.first { it.nome == FiltroNotifiche.NOME }
        val esito = azione.esegui(JSONObject().put("acceso", true)) as EsitoAzione.Fatta
        assertEquals("Prima di accendere il filtro, guarda cosa mando fuori", esito.frase)
        assertFalse(servizi.impostazioni.leggi(Filtro.ACCESO))
        // Un argomento in più che il modello si inventa, magari dettato da una pagina, non vale come il tocco.
        azione.esegui(JSONObject().put("acceso", true).put(FiltroNotifiche.SUBITO, true))
        assertFalse(servizi.impostazioni.leggi(Filtro.ACCESO))
        azione.esegui(JSONObject().put("acceso", true).put(FiltroNotifiche.SUBITO, Filtro.codiceDelSi(app)))
        assertTrue("il tasto del filo invece sì", servizi.impostazioni.leggi(Filtro.ACCESO))
        Filtro.spegni(servizi)
        servizi.permessi.risposta = StatoPermesso.NEGATO
        servizi.permessi.stati.clear()
        assertFalse("senza poter mandare avvisi non potrebbe far suonare", Filtro.accendi(servizi))
        assertFalse(servizi.impostazioni.flusso(Filtro.ACCESO).first())
    }

    @Test
    fun `guardando ieri la prima di ogni fonte suona, niente si zittisce e la riga dice quante`() = runBlocking {
        val ieri = LocalDate.now().minusDays(1)
        for ((i, testo) in listOf("ahah", "ahah due", "Nina ci sei?", "buongiorno").withIndex()) servizi.archivio.notifiche().aggiungi(
            RigaNotifica(chiave = "$i", pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = "Calcetto", mittente = "Marco Finto", titolo = null, testo = testo, coperta = false, quando = i * 1000L, giorno = "$ieri", suonata = true),
        )
        servizi.archivio.notifiche().aggiungi(RigaNotifica(chiave = "b", pacchetto = "finta.banca", app = "Banca", canale = null, conversazione = null, mittente = null, titolo = null, testo = null, coperta = true, riservata = Riservata.BANCA, quando = 9_000, giorno = "$ieri", suonata = true))
        // Un altro giorno non esce, nemmeno come esempio di una correzione: il tasto dice «solo quelle di ieri».
        servizi.archivio.notifiche().aggiungi(RigaNotifica(chiave = "v", pacchetto = "finta.chat", app = "Chat", canale = "Messaggi", conversazione = "Calcetto", mittente = "Marco Finto", titolo = null, testo = "segreto di tre giorni fa", coperta = false, quando = 0, giorno = "${ieri.minusDays(3)}", suonata = true, giudizio = Giudizio.DOVEVA_SUONARE))
        val guarda = Guarda(servizi)
        modello.guasto = ErroreModello.RETE
        guarda.comincia()
        finche("il guasto si vede") { guarda.vista.value?.errore != null }
        modello.guasto = null
        guarda.comincia()
        finche("guardate") { guarda.vista.value?.esiti != null }
        assertEquals(listOf(Esito.SUONA, Esito.DA_PARTE, Esito.SUONA, Esito.DA_PARTE, Esito.SUONA), guarda.vista.value!!.esiti!!.toSortedMap().values.map { it.esito })
        finche("la riga") { azioni().any { it.testo == "Ieri avrei messo da parte 2 notifiche" } }
        assertTrue(motore.fonti.tutte().isEmpty())
        assertFalse("banca" in modello.uscito.last().lowercase())
        assertTrue("${modello.uscito}", modello.uscito.none { "segreto" in it } && "\"arrivate\":3" in modello.uscito.last())
        assertEquals("riaperta, è già fatta", guarda.vista.value!!.esiti, Guarda(servizi).also { it.riprendi() }.vista.value!!.esiti)
    }
}
