package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/**
 * Una cosa imparata di notte: una parola che ora trova [nome], o una preferenza sulle notifiche. Annullata resta scritta, così
 * non si propone di nuovo. Di una parola [fonte] e [chiave] sono quelle della voce di ricerca; di una preferenza [chiave] è ciò
 * che l'utente aveva corretto.
 */
@Entity(tableName = "imparate", primaryKeys = ["argomento", "fonte", "chiave", "testo"], indices = [Index("notte")])
data class RigaImparata(
    val argomento: String,
    val fonte: String,
    val chiave: String,
    /** La parola, o la frase della preferenza. */
    val testo: String,
    val nome: String,
    /** Il giorno in cui è finita la notte, AAAA-MM-GG. */
    val notte: String,
    val quando: Long,
    val peso: Int,
    /** Il peso che aveva la stessa parola: «Annulla» lo rimette. Nullo se prima non c'era. */
    val pesoPrima: Int? = null,
    /** Cosa aveva cercato l'utente. Nullo per le parole preparate senza una ricerca. */
    val cercata: String? = null,
    val perche: String? = null,
    /** Solo per una preferenza: se fa suonare o fa tacere. */
    val suona: Boolean? = null,
    val annullata: Boolean = false,
    /** L'ultimo «Annulla» quante ne toglieva insieme: «Rimetti tutto» non riporta quella che si era tolta a parte. */
    val annullataCon: Con = Con.DA_SOLA,
) {
    /** In ordine di quante ne toglie. In tabella c'è il nome: non si cambia più (InTestoTest). */
    enum class Con { DA_SOLA, LA_SUA_APP, LA_NOTTE }
}

/** Ciò che è già stato riletto, anche se non ha insegnato niente: non si ripaga. [fino]: per ciò che si segue nel tempo. */
@Entity(tableName = "rilette", primaryKeys = ["argomento", "cosa"])
data class RigaRiletta(val argomento: String, val cosa: String, val fino: Long)

/** Una notte di lavoro. [evento]: la sua riga nel filo. [finita]: non c'è altro da fare fino alla prossima. [ricerche] e gli altri: quante cose ha riletto. */
@Entity(tableName = "notti", primaryKeys = ["giorno"])
data class RigaNotte(val giorno: String, val da: Long, val evento: Long? = null, val finita: Boolean = false, val ricerche: Int = 0, val app: Int = 0, val correzioni: Int = 0)

@Dao
interface TabellaRiflessione {
    @Query("SELECT * FROM imparate ORDER BY quando DESC, nome, testo")
    fun imparate(): Flow<List<RigaImparata>>

    @Query("SELECT * FROM imparate WHERE notte = :notte ORDER BY quando, nome, testo")
    fun diNotte(notte: String): Flow<List<RigaImparata>>

    /** Le preferenze che valgono, per chi giudica le notifiche. */
    @Query("SELECT * FROM imparate WHERE suona IS NOT NULL AND annullata = 0 ORDER BY quando")
    fun preferenze(): Flow<List<RigaImparata>>

    @Upsert
    suspend fun scrivi(righe: List<RigaImparata>)

    @Query("SELECT * FROM rilette WHERE argomento = :argomento")
    suspend fun rilette(argomento: String): List<RigaRiletta>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun segnaRilette(righe: List<RigaRiletta>)

    @Query("SELECT * FROM notti WHERE giorno = :giorno")
    suspend fun notte(giorno: String): RigaNotte?

    @Upsert
    suspend fun scrivi(notte: RigaNotte)

    /** Quanto è costata la notte in un periodo. */
    @Query(
        "SELECT COALESCE(SUM(microdollari), 0) AS microdollari, COALESCE(SUM(conto = 'STIMATO'), 0) AS stimate FROM spesa " +
            "WHERE perche = '${RigaSpesa.DI_NOTTE}' AND quando BETWEEN :da AND :a AND conto != 'PRENOTATO'",
    )
    fun speso(da: Long, a: Long = Long.MAX_VALUE): Flow<Spesa>
}
