package red.filo.app.comune.archivio

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * Ogni volta che un'app è stata aperta, con ciò che c'era intorno. [pacchetto] è la `chiaveUso` dell'app, che per una di
 * lavoro dice anche il profilo; [prima] quella chiusa appena prima. [fraLeQuattro] e [fraLeOtto]: se in quel momento era in
 * casa, e se lo sarebbe stata con otto posti; nulli quando non si sa. È così che si misura quanto Filo ci prende.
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
    val fraLeOtto: Boolean? = null,
    /** L'ha aperta Filo: resta valida anche senza il permesso di vedere l'uso delle app. */
    @ColumnInfo(defaultValue = "0") val daFilo: Boolean = false,
)

/** Su [aperture] contate da [da], quante app erano fra le quattro e quante lo sarebbero state fra otto. */
data class QuanteGiuste(val aperture: Int, val quattro: Int, val otto: Int, val da: Long?)

@Dao
interface TabellaUso {
    /** Android ripete l'uso dei giorni passati a ogni lettura: una riga che c'è già resta com'è. */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun aggiungi(righe: List<RigaUso>)

    @Query("SELECT * FROM uso_app WHERE quando >= :da ORDER BY quando, id")
    suspend fun da(da: Long): List<RigaUso>

    @Query("UPDATE uso_app SET fraLeQuattro = :fraLeQuattro, fraLeOtto = :fraLeOtto WHERE pacchetto = :pacchetto AND quando = :quando")
    suspend fun segna(pacchetto: String, quando: Long, fraLeQuattro: Boolean, fraLeOtto: Boolean)

    @Query(
        "SELECT COUNT(*) AS aperture, COALESCE(SUM(fraLeQuattro), 0) AS quattro, COALESCE(SUM(fraLeOtto), 0) AS otto, MIN(quando) AS da " +
            "FROM uso_app WHERE fraLeOtto IS NOT NULL AND (daFilo OR NOT :soloDaFilo)",
    )
    fun quanteGiuste(soloDaFilo: Boolean): Flow<QuanteGiuste>
}
