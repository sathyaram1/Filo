package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * Le prime righe di un documento del telefono. [id] è quello che gli dà Android; con [modificato] e [dimensione] si sa se è
 * ancora lo stesso. [testo] nullo: letto e senza niente da cercare (una scansione, un file rovinato), e non si rilegge.
 */
@Entity(tableName = "testi_dei_file")
data class RigaTestoDiFile(@PrimaryKey val id: Long, val modificato: Long, val dimensione: Long, val testo: String?)

@Dao
interface TabellaTestiDeiFile {
    @Query("SELECT * FROM testi_dei_file")
    suspend fun tutti(): List<RigaTestoDiFile>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun metti(riga: RigaTestoDiFile)

    /** Al massimo qualche centinaio alla volta. */
    @Query("DELETE FROM testi_dei_file WHERE id IN (:id)")
    suspend fun togli(id: List<Long>)

    @Query("DELETE FROM testi_dei_file")
    suspend fun svuota()
}
