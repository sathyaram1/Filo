package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

/**
 * Le notifiche arrivate. Il testo ci entra già [coperta] se porta un codice di accesso o viene da una banca: qui non passa
 * mai in chiaro. [esito] è quello di Filo, [giudizio] quello dell'utente.
 */
@Entity(tableName = "notifiche", indices = [Index("quando"), Index("chiave")])
data class RigaNotifica(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** Quella che le dà Android: serve per ritrovarla nella tendina finché c'è. */
    val chiave: String,
    val pacchetto: String,
    val canale: String?,
    /** Il nome della chat come lo mostra la sua app. In una chat a due può mancare, e vale [mittente]: da qui le chat recenti. */
    val conversazione: String?,
    val mittente: String?,
    val titolo: String?,
    val testo: String?,
    val coperta: Boolean,
    val quando: Long,
    val apertaIl: Long? = null,
    val toltaIl: Long? = null,
    val esito: Esito? = null,
    val giudizio: Giudizio? = null,
) {
    // In tabella ci sono i nomi: non si cambiano più (InTestoTest).
    enum class Esito { SUONA, SENZA_SUONO, DA_PARTE }
    enum class Giudizio { DOVEVA_SUONARE, NON_DOVEVA_SUONARE }
}

@Dao
interface TabellaNotifiche {
    @Insert
    suspend fun aggiungi(riga: RigaNotifica): Long

    @Update
    suspend fun aggiorna(riga: RigaNotifica): Int

    /** L'ultima con quella chiave: Android la riusa quando la notifica cambia. */
    @Query("SELECT * FROM notifiche WHERE chiave = :chiave ORDER BY id DESC LIMIT 1")
    suspend fun ultima(chiave: String): RigaNotifica?

    @Query("SELECT * FROM notifiche WHERE quando >= :da AND quando < :a ORDER BY quando, id")
    fun fra(da: Long, a: Long): Flow<List<RigaNotifica>>

    @Query("DELETE FROM notifiche WHERE id = :id")
    suspend fun togli(id: Long)
}
