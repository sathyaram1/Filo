package red.filo.app.comune.archivio

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Fts4
import androidx.room.FtsOptions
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

    /** Quello, o se non c'è più quello che gli stava prima. */
    @Query("SELECT * FROM eventi WHERE id <= :id ORDER BY id DESC LIMIT 1")
    suspend fun leggiOPrima(id: Long): RigaEvento?

    /** [prima] righe fino al posto ([quando], [id]) compreso, e [dopo] righe dopo. Le due metà camminano sull'indice. */
    @Query(
        "SELECT * FROM (SELECT * FROM eventi WHERE quando <= :quando AND (quando < :quando OR id <= :id) ORDER BY quando DESC, id DESC LIMIT :prima) " +
            "UNION ALL SELECT * FROM (SELECT * FROM eventi WHERE quando >= :quando AND (quando > :quando OR id > :id) ORDER BY quando, id LIMIT :dopo) " +
            "ORDER BY quando, id",
    )
    fun intorno(quando: Long, id: Long, prima: Int, dopo: Int): Flow<List<RigaEvento>>

    @Query(
        "SELECT eventi.* FROM eventi JOIN eventi_cercati ON eventi.id = eventi_cercati.rowid WHERE eventi_cercati MATCH :parole " +
            "ORDER BY eventi.tipo = 'gruppo', eventi.quando DESC, eventi.id DESC LIMIT :quanti",
    )
    suspend fun cerca(parole: String, quanti: Int): List<RigaEvento>
}

/**
 * L'indice delle parole del filo. Lo tiene pari Room da sé: una cosa tolta esce anche da qui nello stesso momento.
 * `remove_diacritics=2`: anche due accenti sulla stessa lettera, come in «Nguyễn».
 */
@Fts4(contentEntity = RigaEvento::class, tokenizer = FtsOptions.TOKENIZER_UNICODE61, tokenizerArgs = ["remove_diacritics=2"])
@Entity(tableName = "eventi_cercati")
data class RigaCercata(val testo: String)
