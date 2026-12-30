package red.filo.app.comune.archivio

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import kotlinx.coroutines.Dispatchers

/**
 * L'unico database dell'app. Una tabella per file, con le sue domande accanto: chi ne aggiunge una non tocca le altre.
 * Cambiare una tabella: patterns/android-aree-e-contratti.md. Resta sul telefono: res/xml/regole_dati.xml.
 */
@Database(
    version = Archivio.VERSIONE,
    entities = [
        RigaEvento::class, RigaRicerca::class, RigaParola::class, RigaScelta::class,
        RigaUso::class, RigaNotifica::class, RigaFrase::class, RigaSpesa::class,
        RigaBuco::class, RigaTempo::class, RigaGiorno::class, RigaCercata::class,
        RigaCodice::class, RigaGiornoQr::class, RigaTestoDiFile::class,
        RigaImparata::class, RigaRiletta::class, RigaNotte::class, RigaFonte::class,
        RigaRisposta::class,
        RigaPagina::class, RigaPaginaCercata::class, RigaCampi::class, RigaGiornoPagine::class,
        RigaImpegno::class,
    ],
)
abstract class Archivio : RoomDatabase() {
    abstract fun eventi(): TabellaEventi
    abstract fun ricerca(): TabellaRicerca
    abstract fun scelte(): TabellaScelte
    abstract fun uso(): TabellaUso
    abstract fun notifiche(): TabellaNotifiche
    abstract fun frasi(): TabellaFrasi
    abstract fun spesa(): TabellaSpesa
    abstract fun ascolto(): TabellaAscolto
    abstract fun codici(): TabellaCodici
    abstract fun testiDeiFile(): TabellaTestiDeiFile
    abstract fun riflessione(): TabellaRiflessione
    abstract fun fonti(): TabellaFonti
    abstract fun risposte(): TabellaRisposte
    abstract fun pagine(): TabellaPagine
    abstract fun impegni(): TabellaImpegni

    companion object {
        const val VERSIONE = 12
        const val FILE = "filo.db"

        /** Un passo per ogni versione nuova, dalla precedente. */
        val PASSI: Array<Migration> = arrayOf(
            passo(1) {
                execSQL("ALTER TABLE uso_app ADD COLUMN fraLeOtto INTEGER")
                execSQL("ALTER TABLE uso_app ADD COLUMN daFilo INTEGER NOT NULL DEFAULT 0")
            },
            passo(2) {
                execSQL("ALTER TABLE notifiche ADD COLUMN app TEXT")
                execSQL("ALTER TABLE notifiche ADD COLUMN giorno TEXT NOT NULL DEFAULT ''")
                execSQL("ALTER TABLE notifiche ADD COLUMN suonata INTEGER")
                execSQL("ALTER TABLE notifiche ADD COLUMN fine TEXT")
                execSQL("ALTER TABLE notifiche ADD COLUMN riservata TEXT")
                execSQL("ALTER TABLE notifiche ADD COLUMN nascosta INTEGER NOT NULL DEFAULT 0")
                execSQL("CREATE INDEX IF NOT EXISTS index_notifiche_giorno ON notifiche (giorno)")
                execSQL("CREATE TABLE IF NOT EXISTS buchi_ascolto (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, da INTEGER NOT NULL, a INTEGER, causa TEXT NOT NULL)")
                execSQL("CREATE INDEX IF NOT EXISTS index_buchi_ascolto_da ON buchi_ascolto (da)")
                execSQL("CREATE TABLE IF NOT EXISTS tempi_ascolto (cosa TEXT NOT NULL, schermoAcceso INTEGER NOT NULL, quante INTEGER NOT NULL, somma INTEGER NOT NULL, massimo INTEGER NOT NULL, PRIMARY KEY(cosa, schermoAcceso))")
                execSQL("CREATE TABLE IF NOT EXISTS giorni_notifiche (giorno TEXT NOT NULL, evento INTEGER NOT NULL, quando INTEGER NOT NULL, titolo TEXT NOT NULL, PRIMARY KEY(giorno))")
            },
            // L'indice delle parole del filo. Ciò che lo tiene pari con gli eventi (i trigger) lo rimette Room dopo ogni passo.
            passo(3) {
                execSQL("CREATE VIRTUAL TABLE IF NOT EXISTS `eventi_cercati` USING FTS4(`testo` TEXT NOT NULL, tokenize=unicode61 `remove_diacritics=2`, content=`eventi`)")
                execSQL("INSERT INTO `eventi_cercati`(`eventi_cercati`) VALUES('rebuild')")
            },
            passo(4) {
                execSQL("CREATE TABLE IF NOT EXISTS codici_letti (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, quando INTEGER NOT NULL, giorno TEXT NOT NULL, da TEXT NOT NULL, testo TEXT NOT NULL, fatto TEXT)")
                execSQL("CREATE INDEX IF NOT EXISTS index_codici_letti_giorno ON codici_letti (giorno)")
                execSQL("CREATE TABLE IF NOT EXISTS giorni_qr (giorno TEXT NOT NULL, accensioni INTEGER NOT NULL, conQr INTEGER NOT NULL, millis INTEGER NOT NULL, evento INTEGER, PRIMARY KEY(giorno))")
            },
            passo(5) {
                execSQL("CREATE TABLE IF NOT EXISTS testi_dei_file (id INTEGER NOT NULL, modificato INTEGER NOT NULL, dimensione INTEGER NOT NULL, testo TEXT, PRIMARY KEY(id))")
            },
            passo(6) {
                execSQL("ALTER TABLE frasi_in_attesa ADD COLUMN dati TEXT NOT NULL DEFAULT '{}'")
                execSQL("ALTER TABLE spesa ADD COLUMN conto TEXT NOT NULL DEFAULT 'VERO'")
            },
            passo(7) {
                execSQL("ALTER TABLE parole ADD COLUMN peso INTEGER NOT NULL DEFAULT 2")
                execSQL(
                    "CREATE TABLE IF NOT EXISTS imparate (argomento TEXT NOT NULL, fonte TEXT NOT NULL, chiave TEXT NOT NULL, testo TEXT NOT NULL, nome TEXT NOT NULL, notte TEXT NOT NULL, " +
                        "quando INTEGER NOT NULL, peso INTEGER NOT NULL, pesoPrima INTEGER, cercata TEXT, perche TEXT, suona INTEGER, annullata INTEGER NOT NULL, annullataCon TEXT NOT NULL, PRIMARY KEY(argomento, fonte, chiave, testo))",
                )
                execSQL("CREATE INDEX IF NOT EXISTS index_imparate_notte ON imparate (notte)")
                execSQL("CREATE TABLE IF NOT EXISTS rilette (argomento TEXT NOT NULL, cosa TEXT NOT NULL, fino INTEGER NOT NULL, PRIMARY KEY(argomento, cosa))")
                execSQL(
                    "CREATE TABLE IF NOT EXISTS notti (giorno TEXT NOT NULL, da INTEGER NOT NULL, evento INTEGER, finita INTEGER NOT NULL, " +
                        "ricerche INTEGER NOT NULL, app INTEGER NOT NULL, correzioni INTEGER NOT NULL, PRIMARY KEY(giorno))",
                )
            },
            passo(8) {
                execSQL("ALTER TABLE notifiche ADD COLUMN perche TEXT")
                execSQL("ALTER TABLE notifiche ADD COLUMN aspetta INTEGER")
                execSQL("ALTER TABLE notifiche ADD COLUMN frase TEXT")
                execSQL(
                    "CREATE TABLE IF NOT EXISTS fonti_notifiche (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, chiave TEXT NOT NULL, genere TEXT NOT NULL, pacchetto TEXT NOT NULL, " +
                        "app TEXT, nome TEXT NOT NULL, zittitaIl INTEGER, perche TEXT, regola TEXT, parole TEXT, scade INTEGER, cambiata INTEGER NOT NULL DEFAULT 0)",
                )
                execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_fonti_notifiche_chiave ON fonti_notifiche (chiave)")
            },
            passo(9) {
                execSQL("ALTER TABLE notifiche ADD COLUMN rispostaIl INTEGER")
                execSQL(
                    "CREATE TABLE IF NOT EXISTS risposte_pronte (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, conversazione TEXT NOT NULL, pacchetto TEXT NOT NULL, app TEXT, nome TEXT NOT NULL, " +
                        "fino INTEGER NOT NULL, impronta TEXT NOT NULL, frase TEXT, testo TEXT NOT NULL, prima TEXT, tipo TEXT NOT NULL, sua INTEGER NOT NULL, manca INTEGER NOT NULL, " +
                        "modello TEXT, stato TEXT NOT NULL, scritta INTEGER NOT NULL, cambiata INTEGER NOT NULL, evento INTEGER)",
                )
                execSQL("CREATE INDEX IF NOT EXISTS index_risposte_pronte_conversazione ON risposte_pronte (conversazione)")
                execSQL("CREATE INDEX IF NOT EXISTS index_risposte_pronte_cambiata ON risposte_pronte (cambiata)")
            },
            passo(10) {
                execSQL(
                    "CREATE TABLE IF NOT EXISTS pagine (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, quando INTEGER NOT NULL, giorno TEXT NOT NULL, indirizzo TEXT NOT NULL, " +
                        "sito TEXT NOT NULL, titolo TEXT NOT NULL, testo TEXT NOT NULL, punto TEXT, storia TEXT, delicata INTEGER NOT NULL)",
                )
                for (colonna in listOf("giorno", "quando", "indirizzo")) execSQL("CREATE INDEX IF NOT EXISTS index_pagine_$colonna ON pagine ($colonna)")
                execSQL("CREATE VIRTUAL TABLE IF NOT EXISTS `pagine_cercate` USING FTS4(`indirizzo` TEXT NOT NULL, `titolo` TEXT NOT NULL, `testo` TEXT NOT NULL, tokenize=unicode61 `remove_diacritics=2`, content=`pagine`)")
                execSQL("CREATE TABLE IF NOT EXISTS campi_a_meta (pagina INTEGER NOT NULL, quando INTEGER NOT NULL, campi TEXT NOT NULL, PRIMARY KEY(pagina))")
                execSQL("CREATE TABLE IF NOT EXISTS giorni_pagine (giorno TEXT NOT NULL, evento INTEGER, PRIMARY KEY(giorno))")
            },
            passo(11) {
                execSQL(
                    "CREATE TABLE IF NOT EXISTS impegni (chiave TEXT NOT NULL, cosa TEXT NOT NULL, quando INTEGER NOT NULL, luogo TEXT, parole TEXT, dedotta INTEGER NOT NULL, altre TEXT NOT NULL, " +
                        "zona TEXT, fonti TEXT NOT NULL, chat TEXT, prima INTEGER, suona INTEGER, suonato INTEGER, nuovo INTEGER, saltato INTEGER NOT NULL, via INTEGER NOT NULL, evento INTEGER, PRIMARY KEY(chiave))",
                )
                execSQL("CREATE INDEX IF NOT EXISTS index_impegni_quando ON impegni (quando)")
            },
        )

        private fun passo(da: Int, fai: SQLiteConnection.() -> Unit) = object : Migration(da, da + 1) {
            override fun migrate(connection: SQLiteConnection) = connection.fai()
        }

        fun apri(contesto: Context): Archivio =
            Room.databaseBuilder(contesto, Archivio::class.java, FILE).comeSempre(*PASSI).build()
    }
}

/**
 * Le regole di ogni apertura, prove comprese. SQLite è quello dentro l'app e non quello del telefono, che cambia con la
 * versione di Android: ciò che passa nelle prove passa ovunque. Nessun `fallbackToDestructiveMigration`: a un passo
 * dimenticato l'app si ferma e i dati restano.
 */
fun <T : RoomDatabase> RoomDatabase.Builder<T>.comeSempre(vararg passi: Migration): RoomDatabase.Builder<T> =
    setDriver(BundledSQLiteDriver()).setQueryCoroutineContext(Dispatchers.IO).addMigrations(*passi)
