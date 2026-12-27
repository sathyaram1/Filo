package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/** Da quando a quando Filo non ha visto le notifiche. [a] nullo: ancora adesso. */
@Entity(tableName = "buchi_ascolto", indices = [Index("da")])
data class RigaBuco(@PrimaryKey(autoGenerate = true) val id: Long = 0, val da: Long, val a: Long? = null, val causa: Causa) {
    /** [SPENTO]: l'ha voluto l'utente, e non è un buco. In tabella c'è il nome: non si cambia più (InTestoTest). */
    enum class Causa { SPENTO, PERMESSO, TELEFONO_SPENTO, CHIUSO, NON_SI_SA }
}

/** Quanto ci si mette, sommato: di ogni notifica conta solo il totale, e la tabella resta di poche righe. */
@Entity(tableName = "tempi_ascolto", primaryKeys = ["cosa", "schermoAcceso"])
data class RigaTempo(val cosa: Cosa, val schermoAcceso: Boolean, val quante: Long, val somma: Long, val massimo: Long) {
    /** [ARRIVO]: dalla notifica a quando Filo la riceve. [TOLTA]: dalla richiesta di toglierla a quando è sparita. */
    enum class Cosa { ARRIVO, TOLTA }
}

/** L'evento del filo che tiene ripiegate le notifiche di un giorno. [quando] è il suo, per sapere se è ancora fra gli ultimi. */
@Entity(tableName = "giorni_notifiche")
data class RigaGiorno(@PrimaryKey val giorno: String, val evento: Long, val quando: Long, val titolo: String)

@Dao
interface TabellaAscolto {
    @Insert
    suspend fun aggiungi(buco: RigaBuco): Long

    @Query("SELECT * FROM buchi_ascolto WHERE a IS NULL ORDER BY id DESC LIMIT 1")
    suspend fun aperto(): RigaBuco?

    @Query("SELECT * FROM buchi_ascolto ORDER BY id DESC LIMIT 1")
    fun ultimo(): Flow<RigaBuco?>

    @Query("UPDATE buchi_ascolto SET a = :a WHERE id = :id")
    suspend fun chiudi(id: Long, a: Long)

    @Query("DELETE FROM buchi_ascolto WHERE id = :id")
    suspend fun togliBuco(id: Long)

    @Query("SELECT * FROM buchi_ascolto WHERE da < :a AND (a IS NULL OR a > :da) ORDER BY da")
    fun buchiFra(da: Long, a: Long): Flow<List<RigaBuco>>

    @Query(
        "INSERT INTO tempi_ascolto (cosa, schermoAcceso, quante, somma, massimo) VALUES (:cosa, :schermoAcceso, 1, :millis, :millis) " +
            "ON CONFLICT (cosa, schermoAcceso) DO UPDATE SET quante = quante + 1, somma = somma + excluded.somma, massimo = MAX(massimo, excluded.massimo)",
    )
    suspend fun misura(cosa: RigaTempo.Cosa, schermoAcceso: Boolean, millis: Long)

    @Query("SELECT * FROM tempi_ascolto")
    fun tempi(): Flow<List<RigaTempo>>

    @Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun scrivi(giorno: RigaGiorno)

    @Query("SELECT * FROM giorni_notifiche WHERE giorno = :giorno")
    suspend fun giorno(giorno: String): RigaGiorno?

    @Query("SELECT * FROM giorni_notifiche")
    suspend fun giorni(): List<RigaGiorno>

    @Query("DELETE FROM giorni_notifiche WHERE giorno = :giorno")
    suspend fun togliGiorno(giorno: String)
}
