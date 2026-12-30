package red.filo.app.aree.dati

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.room.immediateTransaction
import androidx.room.useReaderConnection
import androidx.room.useWriterConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.FiloApp
import red.filo.app.ServiziVeri
import red.filo.app.comune.Area
import red.filo.app.comune.Bozza
import red.filo.app.comune.Componente
import red.filo.app.comune.ComponentiAndroid
import red.filo.app.comune.FrasiAMeta
import red.filo.app.comune.archivio.Archivio
import red.filo.app.comune.archivio.RigaBuco
import red.filo.app.comune.archivio.RigaCodice
import red.filo.app.comune.archivio.RigaFrase
import red.filo.app.comune.archivio.RigaGiorno
import red.filo.app.comune.archivio.RigaGiornoPagine
import red.filo.app.comune.archivio.RigaImparata
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaPagina
import red.filo.app.comune.archivio.RigaRiletta
import red.filo.app.comune.archivio.RigaScelta
import red.filo.app.comune.archivio.RigaSpesa
import red.filo.app.comune.archivio.RigaUso
import red.filo.app.comune.contratti.Allegato
import red.filo.app.comune.contratti.CHIAVE_TOLTA
import red.filo.app.comune.contratti.CosaNelFilo
import red.filo.app.comune.contratti.Disfa
import red.filo.app.comune.contratti.ErroreModello
import red.filo.app.comune.contratti.EsitoAnnulla
import red.filo.app.comune.contratti.Impostazione
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.Rientro

private val SFONDO = Impostazione.testo("prova.sfondo", "carta")
private val TETTO = Impostazione.intero("prova.tetto", 20, 1..1000, Rientro.IL_PIU_BASSO)
private val INVIO = Impostazione.siNo("prova.invio", false, Rientro.DA_RIACCENDERE)
private val CHIAVE = Impostazione.testo("prova.chiave", segreta = true)
private const val CHIAVE_INVENTATA = "chiave/inventata+per-la-prova"

// Le chiavi finte si compongono a pezzi: intere, il cancello le prenderebbe per vere.
private const val CHIAVE_DI_UN_ALTRO = "sk-" + "ant-inventata0123456789abcdef"
private const val PRIVATA = "PRIVATE " + "KEY-----"

private object ConImpostazioni : Area {
    override val nome = "prova"
    override val impostazioni = listOf(SFONDO, TETTO, INVIO, CHIAVE)
}

class AppConDati : FiloApp() {
    override val elenco = listOf(ConImpostazioni, Dati)
}

/** Salvare, cancellare, rimettere: sull'archivio vero, sul disco. */
@RunWith(AndroidJUnit4::class)
@Config(application = AppConDati::class)
class CopiaTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val cartella = File(contesto.cacheDir, "prova").apply { mkdirs() }
    private val copia = File(cartella, "Filo.zip")
    private lateinit var servizi: ServiziVeri
    private val lavori get() = servizi.lavoriSuiDati

    @Before
    fun nuovo() { servizi = ServiziVeri(contesto, listOf(ConImpostazioni, Dati)) }

    /** Vale per tutto il processo: le prove dopo si aprirebbero sulla schermata finale di «Cancella tutto». */
    @After
    fun dimentica() { Cancellazione.esito = null }

    /** Un telefono appena svuotato, per davvero: l'archivio si chiude e «Cancella tutto» fa il suo giro. */
    private fun telefonoVuoto() {
        val salvata = copia.takeIf { it.exists() }?.readBytes()
        servizi.archivio.close()
        Cancellazione.riparti = {}
        runBlocking { lavori.cancellaTutto() }
        Cancellazione.completa(contesto)
        assertEquals("si è cancellato tutto", emptyList<String>(), Cancellazione.esito!!.errori)
        val restano = contesto.dataDir.walkTopDown().filter { it.isFile }.map { it.name }.toList()
        assertEquals(emptyList<String>(), restano)
        // Sul telefono il processo riparte; qui è lo stesso, e Android si ricorda i file già letti.
        listOf("impostazioni", "copia_dei_dati", "bozza", "ricerca").forEach(contesto::deleteSharedPreferences)
        cartella.mkdirs()
        salvata?.let(copia::writeBytes)
        nuovo()
    }

    private suspend fun riempi(quante: Int = 3) {
        val domanda = servizi.filo.aggiungi(CosaNelFilo.Domanda("dove ho lasciato\nl'ombrello? ☂️ \"rosso\"", listOf(Allegato.Link("https://esempio.it/a", "Una pagina"))))
        val risposta = servizi.filo.aggiungi(CosaNelFilo.Risposta("In cucina. La chiave è $CHIAVE_DI_UN_ALTRO", finita = false, domanda = domanda.id))
        servizi.filo.aggiungi(CosaNelFilo.Azione("Tolta Bussola", Disfa("togli", "1"), annullata = false))
        servizi.archivio.frasi().aggiungi(RigaFrase(testo = "ricordami il latte", allegati = "[]", scritta = 1_790_000_000_123, evento = domanda.id, perche = ErroreModello.RETE, dati = "{\"risposta\":${risposta.id}}"))
        servizi.archivio.frasi().aggiungi(RigaFrase(testo = "$CHIAVE_DI_UN_ALTRO va bene?", allegati = "[]", scritta = 1_790_000_000_456, evento = null, perche = ErroreModello.CHIAVE))
        repeat(quante) { servizi.archivio.notifiche().aggiungi(notifica(it)) }
        servizi.archivio.scelte().aggiungi(RigaScelta(quando = 5, dove = RigaScelta.Dove.QUATTRO_APP, scelta = RigaScelta.Gesto.ESCLUSA, cosa = "it.gioco"))
        servizi.archivio.uso().aggiungi(listOf(RigaUso(pacchetto = "it.mappe", quando = 1_790_000_100_000, durata = 60_000, cuffie = true), RigaUso(pacchetto = "it.posta", quando = 1_790_000_100_000)))
        servizi.archivio.spesa().aggiungi(RigaSpesa(quando = 7, modello = "finto", perche = "chiedi", ingresso = 1, uscita = 2, microdollari = 3))
        servizi.archivio.ascolto().scrivi(RigaGiorno("2026-09-21", domanda.id, 1_790_000_000_000, "3 notifiche"))
        servizi.archivio.ascolto().aggiungi(RigaBuco(da = 1_790_000_200_000, a = 1_790_000_900_000, causa = RigaBuco.Causa.CHIUSO))
        servizi.archivio.codici().aggiungi(RigaCodice(quando = 1_790_000_300_000, giorno = "2026-09-21", da = RigaCodice.Da.FOTOCAMERA, testo = "https://menu.esempio.it", fatto = RigaCodice.Fatto.APERTO))
        servizi.archivio.codici().conta("2026-09-21", 1, 900)
        servizi.archivio.codici().scriviEvento("2026-09-21", domanda.id)
        // Il numero di una pagina nasce dall'ora, ed è molto più grande degli altri.
        servizi.archivio.pagine().metti(RigaPagina(id = 1_790_000_400_000_000, quando = 1_790_000_400_000, giorno = "2026-09-21", indirizzo = "https://affitti.esempio.it/1", sito = "affitti.esempio.it", titolo = "Due stanze", testo = "col balcone", punto = "{\"y\":9}"))
        servizi.archivio.pagine().scriviGiorno(RigaGiornoPagine("2026-09-21", domanda.id))
        servizi.ricerca.impara("app", "it.mappe", Parola("strada", Origine.UTENTE))
        servizi.impostazioni.scrivi(SFONDO, "foto")
        servizi.impostazioni.scrivi(TETTO, 50)
        servizi.impostazioni.scrivi(CHIAVE, CHIAVE_INVENTATA)
        FrasiAMeta(contesto).lascia(aMeta(CHIAVE_DI_UN_ALTRO), lettere = false)
    }

    /** Scritta nella barra e mai mandata: sta fuori dall'archivio. */
    private fun aMeta(chiave: String) = Bozza.Contenuto("dille che $chiave non va", listOf(Allegato.Link("https://esempio.it/b", "Un'altra")))

    private fun notifica(numero: Int) = RigaNotifica(
        chiave = "0|it.chat|$numero", pacchetto = "it.chat", canale = null, conversazione = "Calcetto", mittente = "Persona $numero", titolo = null,
        // Mezza emoji in fondo: le app tagliano dove capita.
        testo = "ci sei alle $numero? incolla $CHIAVE_INVENTATA \uD83D", coperta = numero % 2 == 0, quando = 1_790_000_000_000 + numero * 1_000L,
        giudizio = RigaNotifica.Giudizio.DOVEVA_SUONARE.takeIf { numero == 1 },
    )

    /** Ogni riga di ogni tabella che va nel file, com'è nell'archivio. Senza gli eventi che raccontano la copia stessa. */
    private suspend fun tutto(): Map<String, List<List<String?>>> = servizi.archivio.useReaderConnection { c ->
        TABELLE.associate { tabella ->
            val dove = tabella.soloDove + if (tabella.nome == EVENTI) " AND testo NOT LIKE 'Dati salvati%' AND testo NOT LIKE 'Aggiunt%' AND testo NOT LIKE 'Completat%'" else ""
            tabella.nome to c.usePrepared("SELECT * FROM `${tabella.nome}` WHERE $dove ORDER BY rowid") { s ->
                buildList { while (s.step()) add(List(s.getColumnCount()) { if (s.isNull(it)) null else s.getText(it) }) }
            }
        }
    }

    private fun salva(): Salvataggio = runBlocking { lavori.salva(Uri.fromFile(copia)); lavori.aspetta(); lavori.salvataggio.value }
    private fun leggi(file: File = copia): Rimessa = runBlocking { lavori.leggi(Uri.fromFile(file)); lavori.aspetta(); lavori.rimessa.value }
    private fun aggiungi(): Rimessa = runBlocking { lavori.aggiungi(); lavori.aspetta(); lavori.rimessa.value }
    private fun anteprima() = (leggi() as Rimessa.DaConfermare).anteprima
    private fun frasiNelTelefono() = FrasiAMeta(contesto).tutte
    private fun dentro(file: File) = ZipFile(file).use { zip -> zip.entries().asSequence().associate { it.name to zip.getInputStream(it).readBytes().decodeToString() } }

    @Test
    fun `salvo, cancello tutto e rimetto, e ritrovo tutto com'era senza la chiave`() = runBlocking {
        riempi()
        val prima = tutto()
        val salvato = salva() as Salvataggio.Fatto
        assertTrue(salvato.frase, salvato.frase.startsWith("Salvato e riletto: 3 notifiche, l'ultima del "))
        assertEquals("la copia è completa", lavori.contenuto.value!!.impronta, lavori.ultima.value!!.impronta)

        val dentro = ZipFile(copia).use { zip -> zip.entries().asSequence().joinToString("\n") { zip.getInputStream(it).readBytes().decodeToString() } }
        for (chiave in listOf(CHIAVE_INVENTATA, CHIAVE_DI_UN_ALTRO)) assertFalse("nel file c'è $chiave", chiave in dentro)
        assertTrue(CHIAVE_TOLTA in dentro && "ci sei alle 2?" in dentro)

        val (esito, conti) = dalComputer(copia)
        assertEquals(conti, 0, esito)
        assertTrue(conti, Regex("notifiche +3 +dal 20").containsMatchIn(conti) && Regex("impostazioni +2").containsMatchIn(conti))
        assertEquals(1, dalComputer(nuovoFile().apply { writeBytes(copia.readBytes().copyOf(1_000)) }).first)

        val componenti = ComponentiAndroid(contesto)
        listOf(Componente.CASA, Componente.ASCOLTO).forEach(componenti::accendi)
        telefonoVuoto()
        assertEquals("non riprende a raccogliere, e il tasto casa resta", listOf(Componente.CASA), Componente.entries.filter(componenti::acceso))
        assertTrue(tutto().values.all { it.isEmpty() })
        assertEquals(listOf("carta", 20, ""), listOf(SFONDO, TETTO, CHIAVE).map { servizi.impostazioni.leggi(it) })

        anteprima()
        val rimessa = aggiungi() as Rimessa.Fatta
        assertTrue(rimessa.frase, rimessa.frase.startsWith("Aggiunte 3 notifiche, "))
        // Cambia solo ciò che deve: le chiavi tolte, la risposta che nessuno finirà, le frasi che partono solo se le tocchi.
        val atteso = prima.mapValues { (_, righe) ->
            righe.map { riga -> riga.map { it?.replace(Regex("^CHIAVE$"), "ALTRO")?.replace(CHIAVE_INVENTATA, CHIAVE_TOLTA)?.replace(CHIAVE_DI_UN_ALTRO, CHIAVE_TOLTA)?.replace("\"finita\":false", "\"finita\":true")?.replace("RETE", "ALTRO") } }
        }
        assertEquals(atteso, tutto())
        assertEquals("la frase a metà", listOf(aMeta(CHIAVE_TOLTA)), frasiNelTelefono())
        assertEquals(listOf("foto", 50, ""), listOf(SFONDO, TETTO, CHIAVE).map { servizi.impostazioni.leggi(it) })
    }

    @Test
    fun `rimessa due volte non raddoppia, e un'etichetta che manca si completa`() = runBlocking {
        riempi()
        // Nel file diventano la stessa parola, che non porta a niente: non entra, e il file resta buono.
        listOf("uno", "due").forEach { servizi.ricerca.impara("app", "it.posta", Parola("$CHIAVE_DI_UN_ALTRO$it", Origine.UTENTE)) }
        salva()
        val una =servizi.archivio.notifiche().fra(0, Long.MAX_VALUE).first().single { it.giudizio != null }
        servizi.archivio.notifiche().aggiorna(una.copy(giudizio = null))
        assertEquals(0L to 1L, anteprima().novita.run { nuove to completate })
        aggiungi()
        val righe = tutto()
        assertEquals(una.giudizio, servizi.archivio.notifiche().ultima(una.chiave)!!.giudizio)
        assertTrue("la seconda volta non c'è niente da aggiungere", anteprima().niente)
        aggiungi()
        assertEquals(righe, tutto())
    }

    @Test
    fun `su un telefono già usato si aggiunge in fondo, le frasi seguono la loro domanda, e Annulla toglie solo quelle`() = runBlocking {
        riempi()
        salva()
        telefonoVuoto()
        // Un altro telefono: gli stessi id, cose diverse. E due notifiche vere uguali in tutto.
        servizi.filo.aggiungi(CosaNelFilo.Nota("qui da prima"))
        repeat(2) { servizi.archivio.notifiche().aggiungi(notifica(50)) }
        servizi.ricerca.impara("app", "it.mappe", Parola("strada", Origine.UTENTE))
        servizi.impostazioni.scrivi(SFONDO, "mio")
        servizi.impostazioni.scrivi(TETTO, 30)
        val prima = tutto()

        assertTrue(anteprima().impostazioni.tettoPiuBasso)
        val evento = (aggiungi() as Rimessa.Fatta).evento!!
        val dopo = tutto()
        assertEquals(5, dopo.getValue(NOTIFICHE).size)
        assertEquals(1, dopo.getValue("parole").size)
        for ((tabella, righe) in prima) assertTrue("$tabella: ciò che c'era resta", dopo.getValue(tabella).containsAll(righe))
        val frase = servizi.archivio.frasi().tutte().first().single { it.evento != null }
        val eventi = servizi.filo.flusso().first()
        assertTrue((eventi.single { it.id == frase.evento }.cosa as CosaNelFilo.Domanda).testo.startsWith("dove ho lasciato"))
        // Con gli id di prima, togliere una domanda di qui porterebbe via la risposta rimessa, e «Continua» scriverebbe in un'altra.
        val risposta = eventi.single { it.cosa is CosaNelFilo.Risposta }
        assertEquals(frase.evento, (risposta.cosa as CosaNelFilo.Risposta).domanda)
        assertEquals(risposta.id, JSONObject(frase.dati).getLong("risposta"))
        // Con l'id di un altro evento, l'ascolto crederebbe il giorno tolto dal filo e ne nasconderebbe le notifiche.
        assertEquals(frase.evento, servizi.archivio.ascolto().giorni().single().evento)
        assertEquals("con gli id cambiati disferebbe la cosa sbagliata", null, eventi.map { it.cosa }.filterIsInstance<CosaNelFilo.Azione>().single { it.testo == "Tolta Bussola" }.disfa)
        assertEquals("vince ciò che si è scelto qui, e il tetto più basso", listOf("mio", 30), listOf(SFONDO, TETTO).map { servizi.impostazioni.leggi(it) })

        servizi.archivio.notifiche().aggiungi(notifica(99))
        assertEquals(EsitoAnnulla.ANNULLATA, servizi.filo.annulla(evento))
        assertEquals(prima.getValue(NOTIFICHE).size + 1, tutto().getValue(NOTIFICHE).size)
        assertEquals(prima - NOTIFICHE, tutto() - NOTIFICHE)
        assertEquals(emptyList<Bozza.Contenuto>(), frasiNelTelefono())
    }

    /** Chi torna alla versione di prima disinstalla Filo: di suo resta solo questo file. */
    @Test
    fun `il file della casa di riserva è la stessa copia, e rientra anche se l'archivio era rimasto a una versione fa`() = runBlocking {
        riempi()
        servizi.archivio.notifiche().aggiungi(notifica(8).copy(testo = "da non rivedere", nascosta = true))
        val diRiserva = nuovoFile().apply { outputStream().use { scriviCopiaDiRiserva(contesto, it) } }
        salva()
        fun senzaOra(file: File) = dentro(file).toMutableMap().apply { put(DESCRIZIONE, JSONObject(getValue(DESCRIZIONE)).apply { remove("scritto") }.toString()) }
        assertEquals(senzaOra(copia), senzaOra(diRiserva))
        assertTrue(dentro(diRiserva).values.none { "da non rivedere" in it || CHIAVE_INVENTATA in it || CHIAVE_DI_UN_ALTRO in it })

        servizi.archivio.close()
        contesto.deleteDatabase(Archivio.FILE)
        val prima = Archivio.VERSIONE - 1
        val schema = JSONObject(File(File(System.getProperty("filo.schemi")!!, Archivio::class.java.name), "$prima.json").readText()).getJSONObject("database").getJSONArray("entities")
        BundledSQLiteDriver().open(contesto.getDatabasePath(Archivio.FILE).path).run {
            repeat(schema.length()) { schema.getJSONObject(it).run { execSQL(getString("createSql").replace("\${TABLE_NAME}", getString("tableName"))) } }
            execSQL("INSERT INTO notifiche (chiave, pacchetto, testo, coperta, quando) VALUES ('0|it.chat|1', 'it.chat', 'ci sei alle 8?', 0, 1790000000000)")
            execSQL("PRAGMA user_version = $prima")
            close()
        }
        copia.outputStream().use { scriviCopiaDiRiserva(contesto, it) }
        contesto.deleteDatabase(Archivio.FILE)
        nuovo()
        telefonoVuoto()
        leggi()
        assertTrue(aggiungi() is Rimessa.Fatta)
        assertEquals("ci sei alle 8?", servizi.archivio.notifiche().fra(0, Long.MAX_VALUE).first().single().testo)
        assertEquals(listOf(aMeta(CHIAVE_TOLTA)) to "foto", frasiNelTelefono() to servizi.impostazioni.leggi(SFONDO))
    }

    @Test
    fun `il file di un Filo più recente entra per ciò che qui si conosce, e si rifiuta solo se qualcosa non si legge`() = runBlocking {
        riempi()
        salva()
        telefonoVuoto()
        rifatta(DESCRIZIONE) { JSONObject(it).put("archivio", Archivio.VERSIONE + 1).toString() }.copyTo(copia, overwrite = true)
        rifatta("notifiche.jsonl") { it.replace("{\"id\":", "{\"umore\":\"buono\",\"id\":") }.copyTo(copia, overwrite = true)
        val strani = listOf(
            rifatta("scelte.jsonl") { it.replace(Regex("\"quando\":\"[^\"]*\""), "\"quando\":5") },
            rifatta(DESCRIZIONE) { d -> JSONObject(d).run { put("tabelle", getJSONArray("tabelle").let { t -> JSONArray(List(t.length(), t::getJSONObject).filter { it.getString("nome") != "scelte" }) }).toString() } },
        )
        for (strano in strani) assertEquals(Rifiuto.PIU_NUOVO.frase, (leggi(strano) as? Rimessa.Rifiutata)?.frase)
        assertTrue(anteprima().piuNuova)
        aggiungi()
        assertEquals(3, tutto().getValue(NOTIFICHE).size)
    }

    @Test
    fun `una notifica tolta dall'elenco non finisce nel file, e la copia rientra`() = runBlocking {
        riempi()
        servizi.archivio.notifiche().aggiungi(notifica(8).copy(testo = "da non rivedere", nascosta = true))
        servizi.archivio.ascolto().scrivi(RigaGiorno("2026-09-20", 9_999, 1_789_900_000_000, "senza più la sua riga"))
        salva()
        val dentro = ZipFile(copia).use { zip -> zip.getInputStream(zip.getEntry("notifiche.jsonl")).readBytes().decodeToString() }
        assertFalse("da non rivedere" in dentro)
        telefonoVuoto()
        leggi()
        assertTrue(aggiungi() is Rimessa.Fatta)
        assertEquals(3, tutto().getValue(NOTIFICHE).size)
    }

    @Test
    fun `una parola annullata dopo aver salvato non torna a trovare, e le ricerche già rilette non si ripagano`() = runBlocking {
        val notte = servizi.archivio.riflessione()
        val imparata = RigaImparata("ricerche", "app", "it.luce", "bolletta", "Luce", "2026-09-21", 1_790_000_000_000, 3, cercata = "bolletta")
        servizi.ricerca.impara("app", "it.luce", Parola("bolletta", Origine.MODELLO, 3))
        notte.scrivi(listOf(imparata))
        notte.segnaRilette(listOf(RigaRiletta("ricerche", "ricerche", 1_790_000_000_000)))
        salva()
        servizi.ricerca.dimentica("app", "it.luce", "bolletta")
        notte.scrivi(listOf(imparata.copy(annullata = true)))
        assertTrue("non c'è niente da aggiungere", anteprima().niente)
        aggiungi()
        assertEquals(emptyList<Any>(), tutto().getValue("parole"))

        telefonoVuoto()
        leggi()
        aggiungi()
        assertEquals("dove non è annullata, trova", 1, tutto().getValue("parole").size)
        assertEquals(listOf(1_790_000_000_000), servizi.archivio.riflessione().rilette("ricerche").map { it.fino })
    }

    @Test
    fun `dopo una rimessa l'ultima notifica di una chat resta quella di adesso`() = runBlocking {
        fun una(quando: Long) = notifica(1).copy(chiave = "0|it.chat|7|gruppo|10100", quando = quando)
        servizi.archivio.notifiche().aggiungi(una(1_780_000_000_000))
        salva()
        telefonoVuoto()
        servizi.archivio.notifiche().aggiungi(una(1_790_000_000_000))
        leggi()
        aggiungi()
        assertEquals(2, tutto().getValue(NOTIFICHE).size)
        assertEquals(1_790_000_000_000, servizi.archivio.notifiche().ultima(una(0).chiave)!!.quando)
    }

    @Test
    fun `chiesti insieme si fanno tutti e due, e Annulla toccato appena compare annulla`() = runBlocking {
        riempi(5_000)
        salva()
        telefonoVuoto()
        leggi()
        // Il file vuoto lo crea Android appena si sceglie il posto.
        val altra = File(cartella, "altra.zip").apply { writeBytes(ByteArray(0)) }
        launch(Dispatchers.Unconfined) { lavori.rimessa.first { it is Rimessa.InCorso && it.a.quanto > 0 }; lavori.salva(Uri.fromFile(altra)) }
        val annullata = async(Dispatchers.Unconfined) { servizi.filo.annulla((lavori.rimessa.first { it is Rimessa.Fatta } as Rimessa.Fatta).evento!!) }
        lavori.aggiungi()
        assertEquals(EsitoAnnulla.ANNULLATA, annullata.await())
        lavori.aspetta()
        assertTrue("il salvataggio chiesto intanto: ${lavori.salvataggio.value}", (leggi(altra) as? Rimessa.DaConfermare) != null)
        assertTrue(tutto().getValue(NOTIFICHE).isEmpty())
    }

    @Test
    fun `se dopo l'aggiunta qualcosa va storto non dice che i dati sono come prima`() = runBlocking {
        riempi()
        salva()
        telefonoVuoto()
        leggi()
        // Il file che serve ad «Annulla» non si può scrivere: come con lo spazio che finisce lì.
        File(contesto.noBackupFilesDir, "ultima-rimessa.db/occupato").mkdirs()
        val esito = aggiungi() as Rimessa.Fatta
        assertEquals("sono entrati, e non si può annullare", 3 to null, tutto().getValue(NOTIFICHE).size to esito.evento)
    }

    @Test
    fun `dove non c'è posto lo dice prima, e dove finisce non lascia un pezzo di copia`() = runBlocking {
        riempi()
        fun salvaIn(posto: Posti) = runBlocking {
            copia.writeText("un pezzo")
            Lavori(servizi, posto).run { salva(Uri.fromFile(copia)); aspetta(); (salvataggio.value as Salvataggio.NonRiuscito).frase }
        }
        val pieno = salvaIn(object : Posti(contesto) { override fun libero(file: ParcelFileDescriptor) = 1_000L })
        assertTrue(pieno, Regex("Servono circa \\d+ KB, qui ne hai 1 KB\\. .*").matches(pieno))
        assertEquals(0L, copia.length())

        val senzaFondo = File("/dev/full")
        assumeTrue(senzaFondo.exists())
        val finisce = object : Posti(contesto) {
            var volte = 0
            override fun apriPerScrivere(dove: Uri) = if (volte++ == 0) ParcelFileDescriptor.open(senzaFondo, ParcelFileDescriptor.MODE_WRITE_ONLY) else super.apriPerScrivere(dove)
            override fun libero(file: ParcelFileDescriptor): Long? = null
        }
        assertEquals("Lo spazio è finito prima della fine. Scegli un altro posto.", salvaIn(finisce))
        assertEquals(0L, copia.length())
    }

    @Test
    fun `una chiave privata esce dal testo intera, anche tagliata o senza intestazione`() {
        val righe = "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg" + "Inventata0+/".repeat(8) + "\nInventata0+/InventataInventata0\nFine=="
        val chiavi = listOf("-----BEGIN $PRIVATA\n$righe\n-----END $PRIVATA", "-----BEGIN RSA $PRIVATA\n${righe.dropLast(7)}", righe, righe.replace("\n", "\\n"))
        for (chiave in chiavi) assertEquals("prima: $CHIAVE_TOLTA, dopo", SenzaChiavi(emptyList()).pulito("prima: $chiave, dopo"))
        // Una notifica fatta apposta non deve chiudere l'app.
        assertEquals(CHIAVE_TOLTA, SenzaChiavi(emptyList()).pulito(righe.take(60) + "\nA".repeat(200_000)))
    }

    @Test
    fun `un file non allenta le protezioni`() {
        val dalFile = mapOf("prova.tetto" to "10", "prova.invio" to "true", "prova.chiave" to "x", "sparita.cosa" to "1", "prova.sfondo" to "foto")
        servizi.impostazioni.scrivi(TETTO, 30)
        val rimesse = servizi.daRimettere(dalFile)
        assertEquals(mapOf("prova.tetto" to "10", "prova.sfondo" to "foto"), rimesse.cambi.associate { it.chiave to it.dopo })
        assertEquals(1 to 2, rimesse.daRiaccendere to rimesse.sconosciute)
        servizi.rimetti(rimesse.cambi)
        servizi.disfa(rimesse.cambi)
        assertEquals(30, servizi.impostazioni.leggi(TETTO))
        assertFalse("tornata mai toccata", servizi.impostazioni.scritta(SFONDO))
    }

    /** Lo script che legge il file sul PC: → con cosa esce, e cosa stampa. */
    private fun dalComputer(file: File): Pair<Int, String> {
        val script = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "strumenti/leggi-copia.mjs") }.first { it.exists() }
        val node = ProcessBuilder("node", script.path, file.path).redirectErrorStream(true).start()
        val detto = node.inputStream.readBytes().decodeToString()
        return node.waitFor() to detto
    }

    private fun nuovoFile() = File.createTempFile("copia", ".zip", cartella)

    /** Riscrive la copia cambiando il contenuto di un file che ha dentro: per lo zip è tutta buona. */
    private fun rifatta(quale: String, come: (String) -> String): File = nuovoFile().also { nuova ->
        ZipFile(copia).use { zip ->
            ZipOutputStream(nuova.outputStream()).use { fuori ->
                zip.entries().asSequence().forEach { voce ->
                    val testo = zip.getInputStream(voce).readBytes().decodeToString()
                    fuori.putNextEntry(ZipEntry(voce.name))
                    fuori.write((if (voce.name == quale) come(testo) else testo).toByteArray())
                }
            }
        }
    }

    @Test
    fun `un file che non va si rifiuta con la sua frase, e non lascia niente`() = runBlocking {
        riempi()
        salva()
        telefonoVuoto()
        servizi.filo.aggiungi(CosaNelFilo.Nota("qui da prima"))
        val prima = tutto()
        val intero = copia.readBytes()
        fun con(byte: ByteArray) = nuovoFile().apply { writeBytes(byte) }
        fun zip(vararg nomi: String) = nuovoFile().also { f ->
            ZipOutputStream(f.outputStream()).use { z -> nomi.forEach { z.putNextEntry(ZipEntry(it)); z.write("{}".toByteArray()) } }
        }
        val toccato = intero.clone().also { it[it.size / 3] = (it[it.size / 3] + 1).toByte() }
        fun manifesto(nome: String, valore: Int) = rifatta(DESCRIZIONE) { JSONObject(it).put(nome, valore).toString() }

        val casi = listOf(
            "tagliato a metà" to (con(intero.copyOf(intero.size / 2)) to Rifiuto.ROVINATO),
            "senza la fine" to (con(intero.copyOf(intero.size - 10)) to Rifiuto.ROVINATO),
            "un byte cambiato" to (con(toccato) to Rifiuto.ROVINATO),
            "una riga in meno" to (rifatta("notifiche.jsonl") { it.substringAfter('\n') } to Rifiuto.ROVINATO),
            "un numero al posto di una data" to (rifatta("scelte.jsonl") { it.replace(Regex("\"quando\":\"[^\"]*\""), "\"quando\":5") } to Rifiuto.ROVINATO),
            "un evento che il filo non leggerebbe" to (rifatta("eventi.jsonl") { it.replace("\"tipo\":\"risposta\"", "\"tipo\":\"altro\"") } to Rifiuto.ROVINATO),
            "parentesi senza fine" to (rifatta("scelte.jsonl") { "[".repeat(200_000) + "\n" } to Rifiuto.ROVINATO),
            "formato più nuovo" to (manifesto("versione", VERSIONE_FORMATO + 1) to Rifiuto.PIU_NUOVO),
            "una frase a metà in meno" to (rifatta(FILE_FRASI) { "" } to Rifiuto.ROVINATO),
            "la copia del computer" to (zip("data.json", "manifest.json", "filo/eventi.jsonl") to Rifiuto.DEL_COMPUTER),
            "un altro zip" to (zip("foto.txt") to Rifiuto.NON_DI_FILO),
            "non uno zip" to (con("ciao".toByteArray()) to Rifiuto.NON_DI_FILO),
            "vuoto" to (con(ByteArray(0)) to Rifiuto.NON_DI_FILO),
            "un file che non c'è" to (File(cartella, "sparito.zip") to Rifiuto.NON_SI_APRE),
        )
        for ((nome, caso) in casi) {
            assertEquals(nome, caso.second.frase, (leggi(caso.first) as? Rimessa.Rifiutata)?.frase)
            assertEquals(nome, prima, tutto())
        }
    }

    @Test
    fun `un file più vecchio entra, con le colonne che allora non c'erano`() = runBlocking {
        riempi()
        salva()
        telefonoVuoto()
        val vecchio = rifatta(DESCRIZIONE) { JSONObject(it).put("archivio", Archivio.VERSIONE - 1).toString() }
        vecchio.copyTo(copia, overwrite = true)
        rifatta("notifiche.jsonl") { it.replace(Regex(",\"giudizio\":[^,}]*"), "") }.copyTo(copia, overwrite = true)
        leggi()
        aggiungi()
        assertEquals(listOf(null, null, null), servizi.archivio.notifiche().fra(0, Long.MAX_VALUE).first().map { it.giudizio })
    }

    @Test
    fun `fermato mentre salva toglie il pezzo, fermato mentre rimette non entra niente`() = runBlocking {
        riempi(5_000)
        // Senza passare da un altro filo: il «Ferma» cade proprio a metà, non quando questo si sveglia.
        launch(Dispatchers.Unconfined) { lavori.salvataggio.first { it is Salvataggio.InCorso && it.a.quanto > 0 }; lavori.fermaSalvataggio() }
        lavori.salva(Uri.fromFile(copia))
        lavori.aspetta()
        assertEquals(Salvataggio.Fermo, lavori.salvataggio.value)
        assertEquals("una copia a metà non resta", 0L, copia.length())
        assertEquals(null, lavori.ultima.value)

        salva()
        telefonoVuoto()
        leggi()
        launch(Dispatchers.Unconfined) { lavori.rimessa.first { it is Rimessa.InCorso && it.a.quanto > 0 }; lavori.fermaRimessa() }
        lavori.aggiungi()
        lavori.aspetta()
        assertTrue(tutto().values.all { it.isEmpty() })
        aggiungi()
        assertEquals("e si può ripartire", 5_000, tutto().getValue(NOTIFICHE).size)
    }

    @Test
    fun `centomila notifiche si salvano in meno di trenta secondi, e in meno di trenta rientrano`() = runBlocking {
        val quante = 100_000
        servizi.archivio.useWriterConnection { it.immediateTransaction { repeat(quante) { servizi.archivio.notifiche().aggiungi(notifica(it)) } } }
        val salvare = misurata { assertTrue(salva().toString(), lavori.salvataggio.value is Salvataggio.Fatto) }
        val stimati = lavori.contenuto.value!!.byte
        println("centomila: salvate in $salvare ms, ${copia.length()} byte, stimati $stimati")
        assertTrue("la stima dello spazio copre il file: $stimati contro ${copia.length()}", stimati >= copia.length())
        telefonoVuoto()
        val rimettere = misurata { leggi(); aggiungi() }
        println("centomila: rimesse in $rimettere ms")
        assertEquals(quante, tutto().getValue(NOTIFICHE).size)
        assertTrue("salvate in $salvare ms, rimesse in $rimettere ms", salvare < 30_000 && rimettere < 30_000)
        assertTrue("con una copia già dentro il confronto regge", misurata { assertTrue(anteprima().niente) } < 30_000)
    }

    private inline fun misurata(cosa: () -> Unit): Long { val da = System.nanoTime(); cosa(); return (System.nanoTime() - da) / 1_000_000 }

    /** Chi aggiunge una tabella all'archivio e non la dice in Tabelle.kt la perderebbe a ogni copia. */
    @Test
    fun `ogni tabella dell'archivio esce, rientra e si cancella`() {
        val schemi = File(System.getProperty("filo.schemi")!!, Archivio::class.java.name)
        val adesso = JSONObject(File(schemi, "${Archivio.VERSIONE}.json").readText()).getJSONObject("database").getJSONArray("entities")
        // Un indice per cercare nei testi si rifà dalla sua tabella, che è quella che esce.
        val tabelle = List(adesso.length()) { adesso.getJSONObject(it) }.filter { !it.has("ftsVersion") }.associate { e ->
            e.getString("tableName") to e.getJSONArray("fields").let { f -> List(f.length()) { f.getJSONObject(it).getString("columnName") } }
        }
        val mancano = tabelle.keys - TABELLE.map { it.nome }.toSet() - FUORI_DAL_FILE.keys
        assertTrue("Non escono col file dei dati: $mancano. Vanno dette in aree/dati/Tabelle.kt, o in FUORI_DAL_FILE col motivo", mancano.isEmpty())
        for (tabella in TABELLE) {
            val inventate = tabella.colonne.map { it.nome } + tabella.chiave - tabelle.getValue(tabella.nome).toSet()
            assertTrue("${tabella.nome} non ha $inventate", inventate.isEmpty())
        }
    }
}
