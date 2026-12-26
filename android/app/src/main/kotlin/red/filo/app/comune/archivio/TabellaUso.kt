package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * Ogni volta che un'app è stata aperta, con ciò che c'era intorno. [prima]: l'app chiusa appena prima. [fraLeQuattro]: se
 * in quel momento era in casa, nullo quando non si sa. È così che si misura quanto Filo ci prende.
 */
@Entity(tableName = "uso_app", indices = [Index("pacchetto", "quando", unique = true), Index("quando")])
data class RigaUso(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val pacchetto: String,
    val quando: Long,
    val durata: Long? = null,
    val prima: String? = null,
    val cuffie: Boolean? = null,
    val fraLeQuattro: Boolean? = null,
)

@Dao
interface TabellaUso {
    /** Android ripete l'uso dei giorni passati a ogni lettura: una riga che c'è già resta com'è. */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun aggiungi(righe: List<RigaUso>)

    @Query("SELECT * FROM uso_app WHERE quando >= :da ORDER BY quando, id")
    suspend fun da(da: Long): List<RigaUso>
}
