package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * Un codice QR letto. [testo] è ciò che c'era scritto senza i segreti: la password di una rete e il segreto di un accesso in
 * due passaggi qui non arrivano. [fatto]: cosa ne è stato davvero fatto col tocco. [giorno]: `AAAA-MM-GG`.
 */
@Entity(tableName = "codici_letti", indices = [Index("giorno")])
data class RigaCodice(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val quando: Long,
    val giorno: String,
    val da: Da,
    val testo: String,
    val fatto: Fatto? = null,
) {
    enum class Da { FOTOCAMERA, SCHERMATA, FOTO }
    enum class Fatto { APERTO, PREPARATO, COPIATO }
}

/**
 * Quante volte Filo ha acceso la fotocamera in un giorno, quante ha trovato un codice e per quanto è rimasta accesa. Solo
 * numeri. [evento]: la riga del filo coi codici di quel giorno.
 */
@Entity(tableName = "giorni_qr")
data class RigaGiornoQr(@PrimaryKey val giorno: String, val accensioni: Int = 0, val conQr: Int = 0, val millis: Long = 0, val evento: Long? = null)

@Dao
interface TabellaCodici {
    /** Con l'id di prima rimette un codice tolto. */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun aggiungi(riga: RigaCodice): Long

    @Query("UPDATE codici_letti SET fatto = :fatto WHERE id = :id")
    suspend fun segna(id: Long, fatto: RigaCodice.Fatto)

    @Query("DELETE FROM codici_letti WHERE id = :id")
    suspend fun togli(id: Long)

    @Query("SELECT * FROM codici_letti WHERE giorno = :giorno ORDER BY quando, id")
    fun delGiorno(giorno: String): Flow<List<RigaCodice>>

    @Query("SELECT * FROM codici_letti ORDER BY quando DESC, id DESC LIMIT :quanti")
    fun ultimi(quanti: Int): Flow<List<RigaCodice>>

    @Query(
        "INSERT INTO giorni_qr (giorno, accensioni, conQr, millis) VALUES (:giorno, 1, :conQr, :millis) " +
            "ON CONFLICT (giorno) DO UPDATE SET accensioni = accensioni + 1, conQr = conQr + excluded.conQr, millis = millis + excluded.millis",
    )
    suspend fun conta(giorno: String, conQr: Int, millis: Long)

    @Query("INSERT INTO giorni_qr (giorno, accensioni, conQr, millis, evento) VALUES (:giorno, 0, 0, 0, :evento) ON CONFLICT (giorno) DO UPDATE SET evento = excluded.evento")
    suspend fun scriviEvento(giorno: String, evento: Long?)

    /** Dal più nuovo. */
    @Query("SELECT * FROM giorni_qr ORDER BY giorno DESC")
    fun giorni(): Flow<List<RigaGiornoQr>>
}
