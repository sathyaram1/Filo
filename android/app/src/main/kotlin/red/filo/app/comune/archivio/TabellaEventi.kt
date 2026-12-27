package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/** Il filo. [testo] è ciò che si cerca; il resto della cosa sta in [dati], e lo legge solo `FiloNellArchivio`. */
@Entity(tableName = "eventi", indices = [Index("quando")])
data class RigaEvento(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val quando: Long,
    val tipo: String,
    val testo: String,
    val dati: String,
)

@Dao
interface TabellaEventi {
    @Insert
    suspend fun aggiungi(riga: RigaEvento): Long

    @Query("UPDATE eventi SET tipo = :tipo, testo = :testo, dati = :dati WHERE id = :id")
    suspend fun aggiorna(id: Long, tipo: String, testo: String, dati: String): Int

    @Query("SELECT * FROM eventi WHERE id = :id")
    suspend fun leggi(id: Long): RigaEvento?

    @Query("DELETE FROM eventi WHERE id = :id")
    suspend fun togli(id: Long)

    /** Il [pezzo] si cerca com'è scritto in `dati`. */
    @Query("SELECT * FROM eventi WHERE tipo = 'domanda' AND instr(dati, :pezzo) > 0 ORDER BY quando, id")
    suspend fun domandeCon(pezzo: String): List<RigaEvento>

    @Query("SELECT * FROM (SELECT * FROM eventi ORDER BY quando DESC, id DESC LIMIT :quanti) ORDER BY quando, id")
    fun ultimi(quanti: Int): Flow<List<RigaEvento>>
}
