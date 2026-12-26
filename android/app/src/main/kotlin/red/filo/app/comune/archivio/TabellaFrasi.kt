package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * Le frasi che aspettano di partire. [scritta] è l'ora in cui l'utente l'ha scritta, e va col messaggio: «fra dieci minuti»
 * si conta da lì. [evento] è la domanda nel filo. [perche] dice cosa aspetta (`rete`, `chiave`, `crediti`, `tetto`): solo
 * quelle che aspettano la rete partono da sole.
 */
@Entity(tableName = "frasi_in_attesa")
data class RigaFrase(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val testo: String,
    /** Come li scrive `allegatiInTesto`. */
    val allegati: String,
    val scritta: Long,
    val evento: Long?,
    val perche: String,
)

@Dao
interface TabellaFrasi {
    @Insert
    suspend fun aggiungi(riga: RigaFrase): Long

    @Query("SELECT * FROM frasi_in_attesa ORDER BY scritta, id")
    fun tutte(): Flow<List<RigaFrase>>

    /** Quante ne ha tolte: chi manda la toglie prima, e se era già andata non la manda due volte. */
    @Query("DELETE FROM frasi_in_attesa WHERE id = :id")
    suspend fun togli(id: Long): Int
}
