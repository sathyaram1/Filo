package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/** Una riga per ogni chiamata a un modello. [perche]: l'area che l'ha fatta. Il denaro è in milionesimi di dollaro. */
@Entity(tableName = "spesa", indices = [Index("quando")])
data class RigaSpesa(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val quando: Long,
    val modello: String,
    val perche: String,
    val ingresso: Long,
    val uscita: Long,
    val microdollari: Long,
)

@Dao
interface TabellaSpesa {
    @Insert
    suspend fun aggiungi(riga: RigaSpesa): Long

    @Query("SELECT COALESCE(SUM(microdollari), 0) FROM spesa WHERE quando >= :da")
    fun da(da: Long): Flow<Long>
}
