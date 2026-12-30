package red.filo.app.comune.archivio

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/**
 * Da dove arrivano le notifiche, quando Filo o l'utente ne hanno deciso qualcosa. Le due decisioni stanno in colonne
 * diverse: finita una [regola] a scadenza torna a valere quella di Filo.
 */
@Entity(tableName = "fonti_notifiche", indices = [Index("chiave", unique = true)])
data class RigaFonte(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** Genere, app e nome insieme: la stessa fonte ha sempre la stessa. */
    val chiave: String,
    val genere: Genere,
    val pacchetto: String,
    val app: String?,
    /** La chat, chi scrive, il tipo di notifica o l'app. */
    val nome: String,
    /** Filo le ha tolto il suono: quando, e perché. */
    val zittitaIl: Long? = null,
    val perche: String? = null,
    /** Cosa ne ha detto l'utente. */
    val regola: Regola? = null,
    /** Con [Regola.SE]: la condizione, con parole sue. */
    val parole: String? = null,
    /** Fin quando vale la [regola]; nullo se non finisce. */
    val scade: Long? = null,
    @ColumnInfo(defaultValue = "0") val cambiata: Long = 0,
) {
    // In tabella ci sono i nomi: non si cambiano più (InTestoTest). Dal più stretto al più largo: il più stretto vince.
    enum class Genere { PERSONA, CHAT, CANALE, APP }
    enum class Regola {
        /** Suona senza che nessuno la giudichi. */
        SEMPRE,

        /** Non suona, qualunque cosa ci sia scritto. */
        MAI,

        /** Suona solo se vale la condizione. */
        SE,

        /** Filo le aveva tolto il suono, e l'utente gliel'ha ridato: da sé non lo toglie più. */
        RIMESSA,

        /** Il testo non esce dal telefono: suona come senza Filo. */
        FUORI,
    }
}

@Dao
interface TabellaFonti {
    @Query("SELECT * FROM fonti_notifiche ORDER BY id")
    fun tutte(): Flow<List<RigaFonte>>

    @Query("SELECT * FROM fonti_notifiche WHERE chiave = :chiave")
    suspend fun leggi(chiave: String): RigaFonte?

    @Query("SELECT * FROM fonti_notifiche WHERE id = :id")
    suspend fun leggi(id: Long): RigaFonte?

    @Upsert
    suspend fun scrivi(riga: RigaFonte)

    @Query("DELETE FROM fonti_notifiche WHERE chiave = :chiave")
    suspend fun togli(chiave: String)
}
