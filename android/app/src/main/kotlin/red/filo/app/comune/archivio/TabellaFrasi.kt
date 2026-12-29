package red.filo.app.comune.archivio

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow
import red.filo.app.comune.contratti.ErroreModello

/**
 * Le domande aperte: in attesa, in corso, o con una conferma da dare. [scritta] è l'ora in cui l'utente l'ha scritta, e va
 * col messaggio: «fra dieci minuti» si conta da lì. [evento] è la domanda nel filo. [perche] è l'errore che l'ha fermata:
 * solo quelle ferme per la rete partono da sole, e una in corso è segnata così perché un arresto a metà la faccia ripartire.
 */
@Entity(tableName = "frasi_in_attesa")
data class RigaFrase(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val testo: String,
    /** Come li scrive `allegatiInTesto`. */
    val allegati: String,
    val scritta: Long,
    val evento: Long?,
    val perche: ErroreModello,
    /** Dove è arrivata, in JSON: lo legge solo l'area che manda le domande. */
    @ColumnInfo(defaultValue = "{}") val dati: String = "{}",
)

@Dao
interface TabellaFrasi {
    @Insert
    suspend fun aggiungi(riga: RigaFrase): Long

    @Query("SELECT * FROM frasi_in_attesa ORDER BY scritta, id")
    fun tutte(): Flow<List<RigaFrase>>

    @Query("SELECT count(*) FROM frasi_in_attesa WHERE instr(allegati, :pezzo) > 0")
    suspend fun quanteCon(pezzo: String): Int

    @Query("UPDATE frasi_in_attesa SET allegati = :allegati WHERE id = :id")
    suspend fun cambiaAllegati(id: Long, allegati: String)

    @Query("SELECT * FROM frasi_in_attesa WHERE id = :id")
    suspend fun leggi(id: Long): RigaFrase?

    @Update
    suspend fun aggiorna(riga: RigaFrase): Int

    /** Quante ne ha tolte: chi manda la toglie prima, e se era già andata non la manda due volte. */
    @Query("DELETE FROM frasi_in_attesa WHERE id = :id")
    suspend fun togli(id: Long): Int

    @Query("SELECT * FROM frasi_in_attesa WHERE evento = :evento LIMIT 1")
    suspend fun delEvento(evento: Long): RigaFrase?

    /** La toglie e la dà com'era in quel momento, per poterla rimettere: chi la manda la riscrive mentre va avanti. */
    @Transaction
    suspend fun prendi(evento: Long): RigaFrase? = delEvento(evento)?.also { togli(it.id) }
}
