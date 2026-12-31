package red.filo.app.comune.archivio

import androidx.room.ColumnInfo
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
    @ColumnInfo(defaultValue = "VERO") val conto: Conto = Conto.VERO,
) {
    enum class Conto {
        /** Quello dato dal fornitore a risposta finita. */
        VERO,

        /** Una risposta interrotta: il conto del fornitore non è arrivato. */
        STIMATO,

        /** Il massimo che una chiamata ancora in corso può costare: conta per il tetto, non per lo speso. */
        PRENOTATO,
    }

    companion object {
        // Il [perche] di ciò che non è una domanda dell'utente: chi ne aggiunge uno lo toglie anche da `usoDa`. Non si cambiano, stanno già nei conti.
        /** Ciò che Filo rilegge di notte. */
        const val DI_NOTTE = "riflessione"

        /** Le notifiche giudicate. */
        const val DEL_FILTRO = "filtro"

        /** Le risposte preparate ai messaggi. */
        const val DELLE_RISPOSTE = "risposte"

        /** Gli impegni cercati nei messaggi. */
        const val DEGLI_IMPEGNI = "impegni"

        /** I lavori dentro un sito. */
        const val DEI_SITI = "siti"

        /** I lavori dentro un'altra app. */
        const val DELLE_APP = "app"
    }
}

/** Quanto si è speso. [stimata]: dentro c'è una risposta interrotta, di cui il conto vero non è arrivato. */
data class Spesa(val microdollari: Long, val stimata: Boolean)

/** Quanto si è usato un modello in un periodo. [prima]: la prima volta. */
data class UsoDelModello(val modello: String, val microdollari: Long, val uscita: Long, val quante: Long, val prima: Long, val ultima: Long)

@Dao
interface TabellaSpesa {
    @Insert
    suspend fun aggiungi(riga: RigaSpesa): Long

    @Query("SELECT COALESCE(SUM(microdollari), 0) FROM spesa WHERE quando >= :da AND conto != 'PRENOTATO'")
    fun da(da: Long): Flow<Long>

    /** Lo stesso, per una parte sola di Filo. */
    @Query("SELECT COALESCE(SUM(microdollari), 0) FROM spesa WHERE quando >= :da AND perche = :perche AND conto != 'PRENOTATO'")
    suspend fun di(perche: String, da: Long): Long

    @Query("SELECT COUNT(*) FROM spesa WHERE quando >= :da AND conto = 'STIMATO'")
    fun stimate(da: Long): Flow<Int>

    /**
     * Il posto per una chiamata, solo se con tutto ciò che è speso e prenotato da [da] sta sotto [tetto]. Il controllo e la
     * scrittura sono un comando solo: due domande insieme non lo superano. → l'id, o un numero negativo se non ci sta.
     */
    @Query(
        "INSERT INTO spesa (quando, modello, perche, ingresso, uscita, microdollari, conto) " +
            "SELECT :quando, :modello, :perche, 0, 0, :microdollari, 'PRENOTATO' " +
            "WHERE (SELECT COALESCE(SUM(microdollari), 0) FROM spesa WHERE quando >= :da) + :microdollari <= :tetto",
    )
    suspend fun prenota(quando: Long, modello: String, perche: String, microdollari: Long, da: Long, tetto: Long): Long

    @Query("UPDATE spesa SET ingresso = :ingresso, uscita = :uscita, microdollari = :microdollari, conto = :conto WHERE id = :id")
    suspend fun chiudi(id: Long, ingresso: Long, uscita: Long, microdollari: Long, conto: RigaSpesa.Conto)

    /** Una chiamata che non è costata niente. */
    @Query("DELETE FROM spesa WHERE id = :id")
    suspend fun togli(id: Long)

    /** Le prenotazioni di quando l'app è stata chiusa a metà: quanto sono costate non si sa, e vale il massimo. */
    @Query("UPDATE spesa SET conto = 'STIMATO' WHERE conto = 'PRENOTATO'")
    suspend fun chiudiPrenotazioni()

    /** Solo le domande dell'utente. */
    @Query(
        "SELECT modello, SUM(microdollari) AS microdollari, SUM(uscita) AS uscita, COUNT(*) AS quante, MIN(quando) AS prima, " +
            "MAX(quando) AS ultima FROM spesa WHERE quando >= :da AND conto != 'PRENOTATO' " +
            "AND perche NOT IN ('${RigaSpesa.DI_NOTTE}', '${RigaSpesa.DEL_FILTRO}', '${RigaSpesa.DELLE_RISPOSTE}', '${RigaSpesa.DEGLI_IMPEGNI}', " +
            "'${RigaSpesa.DEI_SITI}', '${RigaSpesa.DELLE_APP}') GROUP BY modello",
    )
    fun usoDa(da: Long): Flow<List<UsoDelModello>>

    @Query("SELECT COALESCE(MAX(quando), 0) FROM spesa WHERE conto != 'PRENOTATO'")
    fun ultimaPagata(): Flow<Long>
}
