package red.filo.app.comune.archivio

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import red.filo.app.comune.archivio.RigaScelta.Dove
import red.filo.app.comune.archivio.RigaScelta.Gesto
import red.filo.app.comune.contratti.ErroreModello

/** Aggiornare lo schema non deve perdere niente: qui ogni versione mai uscita si riempie e si apre con quella di adesso. */
@RunWith(AndroidJUnit4::class)
class ArchivioTest {
    private val contesto = ApplicationProvider.getApplicationContext<Context>()
    private val schemi = File(System.getProperty("filo.schemi")!!, Archivio::class.java.name)

    @Test
    fun `ogni versione uscita si aggiorna a quella di adesso senza perdere una riga`() {
        val versioni = schemi.listFiles()!!.map { it.nameWithoutExtension.toInt() }.sorted()
        assertEquals("ogni versione ha il suo schema nel repo", (1..Archivio.VERSIONE).toList(), versioni)
        for (versione in versioni) {
            val file = contesto.getDatabasePath(Archivio.FILE).also { contesto.deleteDatabase(Archivio.FILE); it.parentFile!!.mkdirs() }
            val prima = conDati(file) { riempi(it, versione) }
            assertTrue(prima.size >= 8 && prima.values.all { it.size == 2 })
            // Room apre il file alla prima domanda: è lì che lo aggiorna.
            Archivio.apri(contesto).run {
                runBlocking {
                    assertEquals("versione $versione: ciò che c'era già si cerca", 2, eventi().cerca("riga*", 10).size)
                    val prima = eventi().leggi(1)!!
                    eventi().aggiorna(1, prima.tipo, "cambiata", prima.dati)
                    assertEquals("versione $versione: e l'indice segue", listOf(1, 1), listOf("riga*", "cambiata*").map { eventi().cerca(it, 10).size })
                    eventi().aggiorna(1, prima.tipo, prima.testo, prima.dati)
                }
                close()
            }
            val dopo = conDati(file) { db -> prima.keys.associateWith { righe(db, it) } }
            for ((tabella, righe) in prima) {
                assertEquals("versione $versione, $tabella: righe", righe.size, dopo.getValue(tabella).size)
                righe.zip(dopo.getValue(tabella)).forEach { (vecchia, nuova) -> assertEquals("versione $versione, $tabella", vecchia, nuova.filterKeys(vecchia::containsKey)) }
            }
        }
    }

    @Test
    fun `una tabella in più si aggiunge con un passo, e i dati di prima restano`() = runBlocking {
        riempiQuelloVero()
        val passo = object : Migration(Archivio.VERSIONE, Archivio.VERSIONE + 1) {
            override fun migrate(connection: SQLiteConnection) =
                connection.execSQL("CREATE TABLE IF NOT EXISTS `nuova` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `testo` TEXT NOT NULL)")
        }
        val domani = Room.databaseBuilder(contesto, ArchivioDiDomani::class.java, Archivio.FILE).comeSempre(passo).build()
        domani.nuova().aggiungi(RigaNuova(testo = "x"))
        assertEquals(1, domani.nuova().quante())
        assertEquals(1_500L, domani.spesa().da(0).first())
        domani.close()
    }

    @Test
    fun `senza il suo passo l'aggiornamento si ferma, e i dati restano`() = runBlocking {
        riempiQuelloVero()
        val domani = Room.databaseBuilder(contesto, ArchivioDiDomani::class.java, Archivio.FILE).comeSempre().build()
        assertThrows(IllegalStateException::class.java) { runBlocking { domani.nuova().quante() } }
        domani.close()
        Archivio.apri(contesto).run { assertEquals(1_500L, spesa().da(0).first()); close() }
    }

    @Test
    fun `ciò che si scrive si ritrova alla prossima apertura`() = runBlocking {
        riempiQuelloVero()
        assertTrue(contesto.getDatabasePath(Archivio.FILE).exists())
        Archivio.apri(contesto).run { assertEquals(1_500L, spesa().da(0).first()); close() }
    }

    @Test
    fun `le domande di ogni tabella`() = runBlocking {
        val archivio = Room.inMemoryDatabaseBuilder(contesto, Archivio::class.java).comeSempre().build()
        with(archivio.uso()) {
            repeat(2) { aggiungi(listOf(RigaUso(pacchetto = "finta.bussola", quando = 10), RigaUso(pacchetto = "finta.bussola", quando = 20))) }
            assertEquals("Android ripete i giorni passati", listOf(20L), da(15).map { it.quando })
            assertEquals(2, da(0).size)
        }
        with(archivio.scelte()) {
            aggiungi(RigaScelta(quando = 1, dove = Dove.RICERCA, scelta = Gesto.APERTA, cosa = "bussola", frase = "nord"))
            aggiungi(RigaScelta(quando = 2, dove = Dove.QUATTRO_APP, scelta = Gesto.ESCLUSA, cosa = "bussola"))
            togli(Dove.QUATTRO_APP, Gesto.ESCLUSA, "bussola")
            assertEquals(emptyList<RigaScelta>(), di(Dove.QUATTRO_APP).first())
            assertEquals("nord", di(Dove.RICERCA).first().single().frase)
            for ((giorno, tipo) in listOf("impegno", "impegno", "spesa").withIndex()) {
                aggiungi(RigaScelta(quando = giorno.toLong(), dove = Dove.RIGA, scelta = Gesto.RIFIUTATA, cosa = "$tipo $giorno", tipo = tipo))
            }
            togliRifiuti("impegno")
            assertEquals("rimesso un tipo, gli altri restano rifiutati", listOf("spesa 2"), di(Dove.RIGA).first().map { it.cosa })
        }
        with(archivio.frasi()) {
            val id = aggiungi(RigaFrase(testo = "ricordami fra dieci minuti", allegati = allegatiInTesto(emptyList()), scritta = 5, evento = 1, perche = ErroreModello.RETE))
            assertEquals(5L to ErroreModello.RETE, tutte().first().single().let { it.scritta to it.perche })
            assertEquals("la seconda volta era già partita", listOf(1, 0), List(2) { togli(id) })
        }
        with(archivio.notifiche()) {
            val riga = RigaNotifica(chiave = "k", pacchetto = "finta.posta", canale = null, conversazione = null, mittente = "Persona Inventata", titolo = "Ciao", testo = null, coperta = true, quando = 100)
            aggiungi(riga)
            val id = aggiungi(riga.copy(quando = 200))
            val seconda = ultima("k")!!.copy(apertaIl = 250, esito = RigaNotifica.Esito.DA_PARTE, giudizio = RigaNotifica.Giudizio.DOVEVA_SUONARE)
            aggiorna(seconda)
            assertEquals(id, seconda.id)
            assertEquals(listOf(seconda), fra(150, 201).first())
            togli(id)
            assertEquals(100L, ultima("k")!!.quando)
            assertNull(ultima("altra"))
        }
        with(archivio.spesa()) {
            assertEquals("un mese senza spese è zero", 0L, da(0).first())
            for (quando in listOf(1L, 10L, 20L)) aggiungi(RigaSpesa(quando = quando, modello = "finto", perche = "chiedi", ingresso = 1, uscita = 1, microdollari = 7))
            assertEquals(14L, da(10).first())
            suspend fun posto(tetto: Long) = prenota(quando = 30, modello = "finto", perche = "chiedi", microdollari = 6, da = 10, tetto = tetto)
            val preso = posto(tetto = 20)
            assertTrue("prenotato fino all'ultimo, il secondo non ci sta", preso > 0 && posto(tetto = 25) < 0)
            assertEquals("ciò che è prenotato non è ancora speso", 14L, da(10).first())
            chiudi(preso, ingresso = 1, uscita = 1, microdollari = 2, conto = RigaSpesa.Conto.VERO)
            assertEquals("il resto torna libero", 16L to 0, da(10).first() to stimate(10).first())
            posto(tetto = 22)
            chiudiPrenotazioni()
            assertEquals("lasciata a metà da una chiusura vale il massimo", 22L to 1, da(10).first() to stimate(10).first())
        }
        archivio.close()
    }

    private suspend fun riempiQuelloVero() = Archivio.apri(contesto).run {
        spesa().aggiungi(RigaSpesa(quando = 1, modello = "finto", perche = "prova", ingresso = 10, uscita = 5, microdollari = 1_500))
        close()
    }

    private fun <T> conDati(file: File, fai: (SQLiteConnection) -> T): T {
        val db = BundledSQLiteDriver().open(file.path)
        return try { fai(db) } finally { db.close() }
    }

    /** Il database com'era a quella versione, dallo schema nel repo, con due righe in ogni tabella. */
    private fun riempi(db: SQLiteConnection, versione: Int): Map<String, List<Map<String, String?>>> {
        val schema = JSONObject(File(schemi, "$versione.json").readText()).getJSONObject("database")
        val tutte = schema.getJSONArray("entities").let { t -> List(t.length()) { t.getJSONObject(it) } }
        for (t in tutte) {
            val nome = t.getString("tableName")
            db.execSQL(t.getString("createSql").replace("\${TABLE_NAME}", nome))
            t.optJSONArray("indices")?.let { i -> repeat(i.length()) { n -> db.execSQL(i.getJSONObject(n).getString("createSql").replace("\${TABLE_NAME}", nome)) } }
            t.optJSONArray("contentSyncTriggers")?.let { c -> repeat(c.length()) { n -> db.execSQL(c.getString(n)) } }
        }
        // Un indice di parole non ha righe sue: lo riempie la tabella che segue.
        val tabelle = tutte.filterNot { "VIRTUAL TABLE" in it.getString("createSql") }
        for (t in tabelle) {
            val nome = t.getString("tableName")
            val campi = t.getJSONArray("fields").let { c -> List(c.length()) { c.getJSONObject(it) } }
            for (riga in 1..2) {
                val valori = campi.joinToString { c ->
                    when (c.getString("affinity")) { "INTEGER" -> "$riga"; "REAL" -> "$riga.5"; else -> if (c.getString("columnName") == "dati") "'{}'" else "'riga $riga'" }
                }
                db.execSQL("INSERT INTO `$nome` (${campi.joinToString { "`${it.getString("columnName")}`" }}) VALUES ($valori)")
            }
        }
        schema.getJSONArray("setupQueries").let { q -> repeat(q.length()) { db.execSQL(q.getString(it)) } }
        db.execSQL("PRAGMA user_version = $versione")
        return tabelle.map { it.getString("tableName") }.associateWith { righe(db, it) }
    }

    private fun righe(db: SQLiteConnection, tabella: String): List<Map<String, String?>> = db.prepare("SELECT * FROM `$tabella` ORDER BY rowid").use { r ->
        buildList { while (r.step()) add((0 until r.getColumnCount()).associate { r.getColumnName(it) to if (r.isNull(it)) null else r.getText(it) }) }
    }
}

@Entity(tableName = "nuova")
data class RigaNuova(@PrimaryKey(autoGenerate = true) val id: Long = 0, val testo: String)

@Dao
interface TabellaNuova {
    @Insert
    suspend fun aggiungi(riga: RigaNuova)

    @Query("SELECT COUNT(*) FROM nuova")
    suspend fun quante(): Int
}

/** L'archivio come sarà alla prossima versione: le stesse tabelle e una in più. */
@Database(
    version = Archivio.VERSIONE + 1,
    exportSchema = false,
    entities = [
        RigaEvento::class, RigaRicerca::class, RigaParola::class, RigaScelta::class,
        RigaUso::class, RigaNotifica::class, RigaFrase::class, RigaSpesa::class,
        RigaBuco::class, RigaTempo::class, RigaGiorno::class, RigaCercata::class,
        RigaCodice::class, RigaGiornoQr::class, RigaTestoDiFile::class,
        RigaImparata::class, RigaRiletta::class, RigaNotte::class, RigaFonte::class,
        RigaPagina::class, RigaPaginaCercata::class, RigaCampi::class, RigaGiornoPagine::class,
        RigaImpegno::class, RigaNuova::class,
    ],
)
abstract class ArchivioDiDomani : RoomDatabase() {
    abstract fun nuova(): TabellaNuova
    abstract fun spesa(): TabellaSpesa
}
