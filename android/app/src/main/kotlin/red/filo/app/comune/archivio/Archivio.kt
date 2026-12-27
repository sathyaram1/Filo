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
        RigaBuco::class, RigaTempo::class, RigaGiorno::class,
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

    companion object {
        const val VERSIONE = 2
        const val FILE = "filo.db"

        /** Un passo per ogni versione nuova, dalla precedente. */
        val PASSI: Array<Migration> = arrayOf(
            passo(1) {
                execSQL("ALTER TABLE uso_app ADD COLUMN fraLeOtto INTEGER")
                execSQL("ALTER TABLE uso_app ADD COLUMN daFilo INTEGER NOT NULL DEFAULT 0")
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
